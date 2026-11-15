// Debugging: what backed the hard faults of a paging episode. The telemetry counters say which process faulted, not
// what it read back in; that needs a kernel trace, which only an elevated shell may record. The user records one and
// turns it into text (scripts/analyze-hardfaults.js); this module only reads that text. Nothing here starts a trace.
//
//   xperf -on PROC_THREAD+LOADER+HARD_FAULTS   →  reproduce  →  xperf -d hf.etl  →  xperf -i hf.etl -o hf.txt -a dumper
//
// The dumper prints one header line per event type (name, then column names) before the events. Columns are found by
// that header, so a WPT build that adds or reorders columns still parses; a build without a column reports it as missing.
'use strict';

const cells = (line) => line.split(',').map((c) => c.trim());
const IMAGE = /\.(exe|dll|sys|node|ocx|cpl|drv|scr|efi|mui|pyd|winmd)$/i;
const PAGEFILE = /(^|\\)(pagefile|swapfile)\.sys$/i;

/** Pure: which kind of file a fault was read from. `basis` is the file name; a DLL mapped as data still reads as image. */
function sourceOf(file) {
  const name = String(file || '').replace(/^"|"$/g, '').trim();
  if (!name || /^unknown$/i.test(name)) return 'unknown';
  if (PAGEFILE.test(name)) return 'pagefile';
  return IMAGE.test(name) ? 'image' : 'mapped';
}

/** "chrome.exe (1234)" → { name, pid }. */
function processOf(text) {
  const m = /^(.*?)\s*\(\s*(\d+)\s*\)$/.exec(String(text || ''));
  return m ? { name: m[1].trim() || null, pid: Number(m[2]) } : { name: String(text || '').trim() || null, pid: null };
}

/** Pure: dumper text → { faults, starts, missing }. `missing` lists expected columns this dump does not have. */
function parser({ maxFaults = Infinity, maxStarts = Infinity } = {}) {
  // A pid names one process only until it exits: each P-Start opens a new instance of that pid, and the faults that
  // follow belong to it (the dump is in time order). Faults before any start event of a pid stay 'pid-only'.
  const head = {}, faults = [], starts = new Map(), instance = new Map();
  // An empty cell is 'not recorded', never 0.
  const num = (v) => { if (v === undefined || String(v).trim() === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
  let dropped = 0, droppedStarts = 0;
  const push = (line) => {
    const c = cells(line), type = c[0];
    if (type !== 'HardFault' && type !== 'P-Start' && type !== 'P-DCStart') return;
    if (c[1] === 'TimeStamp') { head[type] = c; return; } // the header row of this event type
    const h = head[type];
    if (!h) return;
    if (type === 'HardFault' && faults.length >= maxFaults) { dropped++; return; }
    const at = (...names) => { const i = h.findIndex((n) => names.includes(n)); return i < 0 ? undefined : c[i]; };
    const p = processOf(at('Process Name ( PID)'));
    if (type === 'HardFault') {
      // File names may contain commas: the name is the last column, so it takes the rest of the line.
      const fi = h.indexOf('FileName');
      faults.push({ t: num(at('TimeStamp')), ...p, key: `${p.pid ?? p.name}#${instance.get(p.pid) || 0}`, bytes: num(at('IOSize')), ioUs: num(at('ElapsedTime', 'IOTime')),
        file: fi < 0 ? null : line.split(',').slice(fi).join(',').trim().replace(/^"|"$/g, '') || null });
    } else if (p.pid !== null) {
      // P-DCStart lists processes already running when the trace began; both give the identity the pid alone lacks.
      // A rundown line for a pid that already has an instance (the end-of-trace rundown repeats them) opens nothing.
      if (type === 'P-DCStart' && instance.has(p.pid)) return;
      // Past the limit no new instance is opened: later faults of that pid fall back to pid-only instead of growing the table.
      if (starts.size >= maxStarts) { droppedStarts++; return; }
      instance.set(p.pid, (instance.get(p.pid) || 0) + 1);
      starts.set(`${p.pid}#${instance.get(p.pid)}`, { name: p.name, startUs: type === 'P-Start' ? num(at('TimeStamp')) : null, runningAtStart: type === 'P-DCStart' });
    }
  };
  const end = () => ({ faults, starts, dropped, droppedStarts, missing: !head.HardFault ? ['HardFault'] : ['Process Name ( PID)', 'IOSize', 'FileName'].filter((n) => !head.HardFault.includes(n))
    .concat(head.HardFault.some((n) => n === 'ElapsedTime' || n === 'IOTime') ? [] : ['ElapsedTime']) });
  return { push, end };
}
function parse(text) {
  const p = parser();
  for (const line of String(text).split(/\r?\n/)) p.push(line);
  return p.end();
}

/** Pure: totals per process instance split by backing source, heaviest first. Bytes and I/O time are null when the dump lacks them. */
function summarize({ faults, starts, missing }, { top = 8, files = 3 } = {}) {
  const per = new Map();
  for (const f of faults) {
    const key = f.key;
    const row = per.get(key) || { key, pid: f.pid, name: f.name, faults: 0, bytes: 0, ioMs: 0, sized: 0, timed: 0, sources: {}, files: new Map() };
    const source = sourceOf(f.file);
    const s = row.sources[source] || (row.sources[source] = { faults: 0, bytes: 0 });
    row.faults++; s.faults++;
    row.bytes += f.bytes || 0; s.bytes += f.bytes || 0; row.ioMs += (f.ioUs || 0) / 1000;
    if (f.bytes !== null) row.sized++; if (f.ioUs !== null) row.timed++;
    if (f.file) row.files.set(f.file, (row.files.get(f.file) || 0) + (f.bytes || 1));
    per.set(key, row);
  }
  const noBytes = missing.includes('IOSize'), noTime = missing.includes('ElapsedTime');
  const pids = new Map();
  for (const r of per.values()) pids.set(r.pid, (pids.get(r.pid) || 0) + 1);
  const sizedTotal = faults.filter((f) => f.bytes !== null).length;
  // null = no fault carried the value; `unsized` = how many faults the sum does not cover.
  const total = { faults: faults.length, bytes: noBytes || !sizedTotal ? null : faults.reduce((a, f) => a + (f.bytes || 0), 0), unsized: faults.length - sizedTotal, sources: {} };
  for (const f of faults) total.sources[sourceOf(f.file)] = (total.sources[sourceOf(f.file)] || 0) + 1;
  const processes = [...per.values()].sort((a, b) => (b.bytes - a.bytes) || (b.faults - a.faults)).slice(0, top).map((r) => {
    const id = starts.get(r.key);
    return { pid: r.pid, name: r.name,
      // pid + start time names one process; a pid alone can be reused, and a process that began before the trace has no start event time.
      identity: id ? (id.runningAtStart ? 'running-before-trace' : 'started-in-trace') : 'pid-only', startUs: id?.startUs ?? null,
      pidReused: pids.get(r.pid) > 1, // the same pid named more than one process in this trace: rows are per instance
      faults: r.faults, bytes: noBytes || !r.sized ? null : r.bytes, ioMs: noTime || !r.timed ? null : Math.round(r.ioMs * 10) / 10,
      unsized: r.faults - r.sized, untimed: r.faults - r.timed, sources: r.sources,
      dominant: Object.entries(r.sources).sort((a, b) => (b[1].bytes - a[1].bytes) || (b[1].faults - a[1].faults))[0][0],
      topFiles: [...r.files].sort((a, b) => b[1] - a[1]).slice(0, files).map(([file]) => ({ file, source: sourceOf(file) })) };
  });
  return { basis: 'xperf-dumper', classifiedBy: 'file-name', missing, total, processes };
}

const analyze = (text, options) => summarize(parse(text), options);

const MAX_FILE_BYTES = 2 * 1024 ** 3, MAX_FAULTS = 2000000, MAX_STARTS = 200000, MAX_LINE_CHARS = 16384, MAX_LINES = 50000000;
/**
 * Reads a dumper text file in chunks (a dump is hundreds of MB). Read-only; refuses anything but a regular .txt.
 * Every limit is enforced on what is actually read, not on the size seen before opening: bytes read, number of lines,
 * length of one line, fault rows and process-start rows. Whatever was cut is reported, never silently dropped.
 */
async function analyzeFile(file, options = {}) {
  const fs = require('fs'), path = require('path');
  const maxBytes = options.maxBytes || MAX_FILE_BYTES, maxLine = options.maxLineChars || MAX_LINE_CHARS, maxLines = options.maxLines || MAX_LINES;
  if (typeof file !== 'string' || !path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.txt') throw new Error('xperf dumper가 만든 .txt 파일을 고르세요.');
  // A link or junction is not followed, and a folder is refused before anything is opened.
  if (!(await fs.promises.lstat(file)).isFile()) throw new Error('일반 파일만 읽습니다.');
  const handle = await fs.promises.open(file, 'r');
  try {
    // Size and type come from the open handle, so they describe the file being read rather than a name that may be swapped.
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('일반 파일만 읽습니다.');
    const tooBig = (bytes) => new Error(`파일이 너무 큽니다 (${Math.round(bytes / 1048576)} MB 이상, 상한 ${Math.round(maxBytes / 1048576)} MB). 더 짧게 수집하세요.`);
    if (stat.size > maxBytes) throw tooBig(stat.size);
    const p = parser({ maxFaults: options.maxFaults || MAX_FAULTS, maxStarts: options.maxStarts || MAX_STARTS });
    const decoder = new (require('string_decoder').StringDecoder)('utf8'), buffer = Buffer.allocUnsafe(Math.min(1 << 20, maxBytes + 1));
    let read = 0, lines = 0, longLines = 0, carry = '', skipping = false, stoppedAtLine = false;
    const take = (text) => {
      let from = 0, nl;
      while ((nl = text.indexOf('\n', from)) >= 0) {
        if (lines >= maxLines) { stoppedAtLine = true; return; }
        lines++;
        if (skipping) { skipping = false; longLines++; }
        else if (carry.length + nl - from > maxLine) longLines++;
        else p.push((carry + text.slice(from, nl)).replace(/\r$/, ''));
        carry = ''; from = nl + 1;
      }
      // The rest has no line end yet. Keep at most one line's worth; a longer line is skipped up to its end.
      if (!skipping) { if (carry.length + text.length - from > maxLine) { skipping = true; carry = ''; } else carry += text.slice(from); }
    };
    for (;;) {
      // One byte more than the limit is requested, so a file that grew after it was opened is caught here.
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, maxBytes + 1 - read), null);
      if (!bytesRead) break;
      read += bytesRead;
      if (read > maxBytes) throw tooBig(read);
      take(decoder.write(buffer.subarray(0, bytesRead)));
      if (stoppedAtLine) break;
    }
    if (!stoppedAtLine) { if (skipping) longLines++; else if (carry) { lines++; p.push(carry.replace(/\r$/, '')); } }
    const parsed = p.end();
    let firstUs = null, lastUs = null;
    for (const f of parsed.faults) { if (f.t === null) continue; if (firstUs === null || f.t < firstUs) firstUs = f.t; if (lastUs === null || f.t > lastUs) lastUs = f.t; }
    return { ...summarize(parsed, options), file: path.basename(file), bytes: read, modified: stat.mtime.toISOString(),
      // Trace time is microseconds from the start of the trace. It is not matched against the Hub's own wall-clock record here.
      span: { firstUs, lastUs }, clockMatched: false,
      droppedFaults: parsed.dropped, droppedStarts: parsed.droppedStarts, skippedLongLines: longLines, lines, stoppedAtLineLimit: stoppedAtLine };
  } finally { await handle.close(); }
}

module.exports = { parse, parser, summarize, analyze, analyzeFile, sourceOf, MAX_FILE_BYTES };
