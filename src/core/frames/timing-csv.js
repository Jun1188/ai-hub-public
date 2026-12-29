'use strict';
/**
 * timing-csv.js: offline parser for owner-approved Intel PresentMon CSV text.
 * Pure function: no IO, no capture, no dependencies.
 *
 * parseTiming(text, host) returns one of:
 *   { status: 'ok', records, skipped, metric }
 *   { status: 'hold', reason }   reason is always a fixed code, never input text
 *
 * record: { sample, timestampUs, durationUs, cpuBusyUs, gpuBusyUs }
 *   sample       Local ordinal of accepted rows, starting at 0. It is NOT an engine
 *                frame index and is not evidence of any specific engine pass.
 *   timestampUs  originUs + (selected clock - originNative), in microseconds.
 *   *Us values   Microseconds. Empty, NA or absent is null; a measured 0 stays 0.
 *
 * host: { userOwned: true, isolated: true, platform: 'windows-native', pid, swapChain,
 *         clock, unit, duration, originNative, originUs }
 *   originNative is in the clock's own unit; originUs is session-relative microseconds.
 *
 * skipped counts only rows whose ProcessID or SwapChainAddress differs from the host.
 * Any other defect holds the whole file. Header names match case-insensitively because
 * PresentMon generations differ in casing (msBetweenPresents, MsBetweenPresents).
 */

const LIMITS = Object.freeze({
  chars: 16 * 1024 * 1024,
  rows: 50000,
  columns: 128,
  cellChars: 1024,
});

const CLOCK_UNITS = new Map([
  ['CPUStartTime', ['ms', 's']],
  ['TimeInMs', ['ms']],
  ['TimeInSeconds', ['s']],
]);
const DURATIONS = ['FrameTime', 'MsBetweenPresents'];
const CLOCK_FAMILIES = ['timein', 'cpustarttime'];
const RAW_CLOCK = /qpc|date_?time/;
const ADDRESS = /^0x(?=.*[1-9a-f])[0-9a-f]{1,16}$/i;
const DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/;

// Decimal places between a unit and nanoseconds.
const PLACES = { s: 9, ms: 6, us: 3 };
// Below this bound (about 92 days) a double in microseconds keeps nanosecond steps.
const MAX_NANO = 8000000000000000n;
// A seconds/milliseconds mix-up shifts the ratio by 1000, well past this tolerance.
const SCALE_TOLERANCE = 30;

const BOM = 0xfeff;
const QUOTE = 34;
const COMMA = 44;
const CR = 13;
const LF = 10;
const DIGIT_FIVE = 53;

class Hold extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

function hold(reason) {
  throw new Hold(reason);
}

/** Exact decimal text to BigInt nanoseconds; null when the grammar does not match. */
function toNano(text, places) {
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const digits = match[3] || '';
  if (match[2].length > 15 || digits.length > 20) hold('precision-overflow');
  const fraction = digits.padEnd(places + 1, '0');
  let nano = BigInt(match[2] + fraction.slice(0, places));
  if (fraction.charCodeAt(places) >= DIGIT_FIVE) nano += 1n;
  return match[1] ? -nano : nano;
}

function toMicros(nano) {
  if (nano > MAX_NANO || nano < -MAX_NANO) hold('precision-overflow');
  return Number(nano) / 1000;
}

/** Durations are always milliseconds and never negative. */
function measure(cell) {
  if (cell === '' || cell === 'NA') return null;
  const nano = cell.startsWith('-') ? null : toNano(cell, PLACES.ms);
  if (nano === null) hold('invalid-measurement');
  return toMicros(nano);
}

function readOrigin(value, unit) {
  if (!Number.isFinite(value)) hold('invalid-host');
  const nano = toNano(value.toFixed(PLACES[unit]), PLACES[unit]);
  if (nano === null) hold('invalid-host');
  return nano;
}

function readHost(host) {
  if (host === null || typeof host !== 'object') hold('invalid-host');
  const {
    userOwned, isolated, platform, pid, swapChain,
    clock, unit, duration, originNative, originUs,
  } = host;
  if (userOwned !== true || isolated !== true) hold('not-approved');
  if (platform !== 'windows-native') hold('unsupported-platform');
  if (!Number.isInteger(pid) || pid < 1 || pid > 0xffffffff) hold('invalid-host');
  if (typeof swapChain !== 'string' || !ADDRESS.test(swapChain)) hold('invalid-host');
  if (!CLOCK_UNITS.has(clock)) hold('unsupported-clock');
  if (!CLOCK_UNITS.get(clock).includes(unit)) hold('invalid-unit');
  if (!DURATIONS.includes(duration)) hold('unsupported-duration');
  return {
    pid: String(pid),
    swapChain,
    clock,
    duration,
    places: PLACES[unit],
    originNative: readOrigin(originNative, unit),
    originUs: readOrigin(originUs, 'us'),
  };
}

function readPlain(text, start) {
  let end = start;
  for (; end < text.length; end += 1) {
    const code = text.charCodeAt(end);
    if (code === COMMA || code === LF || code === CR) break;
    if (code === QUOTE) hold('broken-quote');
    if (code < 32) hold('control-character');
    if (end - start >= LIMITS.cellChars) hold('cell-limit');
  }
  return { value: text.slice(start, end), end };
}

/** Reads a quoted cell. PresentMon cells never span lines, so a newline is an error. */
function readQuoted(text, start) {
  let value = '';
  let from = start;
  for (let pos = start; pos < text.length; pos += 1) {
    const code = text.charCodeAt(pos);
    if (code === QUOTE) {
      value += text.slice(from, pos);
      if (text.charCodeAt(pos + 1) !== QUOTE) return { value, end: pos + 1 };
      value += '"';
      pos += 1;
      from = pos + 1;
    } else if (code < 32) {
      hold('broken-quote');
    }
    if (pos - start >= LIMITS.cellChars) hold('cell-limit');
  }
  return hold('broken-quote');
}

function readRow(text, start, maxCells) {
  const cells = [];
  let pos = start;
  for (;;) {
    if (cells.length === maxCells) hold('cell-count');
    const quoted = text.charCodeAt(pos) === QUOTE;
    const cell = quoted ? readQuoted(text, pos + 1) : readPlain(text, pos);
    cells.push(cell.value);
    pos = cell.end;
    const code = text.charCodeAt(pos);
    if (code === COMMA) {
      pos += 1;
      continue;
    }
    if (code === LF) pos += 1;
    else if (code === CR && text.charCodeAt(pos + 1) === LF) pos += 2;
    else if (pos < text.length) hold(code === CR ? 'line-ending' : 'broken-quote');
    return { cells, next: pos };
  }
}

function mapColumns(cells, host) {
  const index = new Map();
  cells.forEach((cell, at) => {
    if (cell === '' || cell !== cell.trim()) hold('invalid-header');
    const name = cell.toLowerCase();
    if (index.has(name)) hold('duplicate-header');
    index.set(name, at);
  });

  const names = [...index.keys()];
  if (names.some((name) => RAW_CLOCK.test(name))) hold('raw-clock');
  for (const family of CLOCK_FAMILIES) {
    if (names.filter((name) => name.startsWith(family)).length > 1) hold('ambiguous-clock');
  }

  const required = (name) => {
    const at = index.get(name.toLowerCase());
    if (at === undefined) hold('missing-column');
    return at;
  };
  const optional = (...aliases) => {
    const found = aliases.filter((name) => index.has(name));
    if (found.length > 1) hold('ambiguous-column');
    return found.length === 1 ? index.get(found[0]) : -1;
  };
  return {
    pid: required('ProcessID'),
    swapChain: required('SwapChainAddress'),
    clock: required(host.clock),
    duration: required(host.duration), // the other duration metric is never read
    cpuBusy: optional('cpubusy', 'mscpubusy'),
    gpuBusy: optional('gpubusy', 'msgpubusy'),
    frameType: optional('frametype'),
  };
}

/**
 * The CPUStartTime header does not state its unit, so the declared unit is checked
 * against the durations. With no usable pair of rows the declaration stands alone.
 */
function checkScale(records) {
  const ratios = [];
  for (let at = 1; at < records.length; at += 1) {
    const { timestampUs, durationUs } = records[at];
    if (durationUs) ratios.push((timestampUs - records[at - 1].timestampUs) / durationUs);
  }
  if (ratios.length === 0) return;
  ratios.sort((a, b) => a - b);
  const median = ratios[ratios.length >> 1];
  if (median > SCALE_TOLERANCE || median < 1 / SCALE_TOLERANCE) hold('unit-mismatch');
}

function parse(text, host) {
  if (typeof text !== 'string') hold('invalid-text');
  if (text.length > LIMITS.chars) hold('size-limit');
  if (!/\S/.test(text)) hold('empty-input');

  const header = readRow(text, text.charCodeAt(0) === BOM ? 1 : 0, LIMITS.columns);
  const width = header.cells.length;
  const columns = mapColumns(header.cells, host);
  const records = [];
  let skipped = 0;
  let rows = 0;
  let previous = null;
  let pos = header.next;

  while (pos < text.length) {
    if (rows === LIMITS.rows) hold('row-limit');
    rows += 1;
    const { cells, next } = readRow(text, pos, width);
    pos = next;
    if (cells.every((cell) => cell === '')) hold('blank-row');
    if (cells.length !== width) hold('cell-count');
    if (cells[columns.pid] !== host.pid || cells[columns.swapChain] !== host.swapChain) {
      skipped += 1;
      continue;
    }
    if (columns.frameType >= 0 && cells[columns.frameType] !== 'Application') {
      hold('untrusted-frame-type');
    }
    const native = toNano(cells[columns.clock], host.places);
    if (native === null) hold('invalid-timestamp');
    if (previous !== null && native <= previous) hold('nonmonotone-timestamp');
    previous = native;
    records.push({
      sample: records.length,
      timestampUs: toMicros(host.originUs + native - host.originNative),
      durationUs: measure(cells[columns.duration]),
      cpuBusyUs: columns.cpuBusy < 0 ? null : measure(cells[columns.cpuBusy]),
      gpuBusyUs: columns.gpuBusy < 0 ? null : measure(cells[columns.gpuBusy]),
    });
  }

  if (records.length === 0) hold('no-matching-rows');
  if (host.clock === 'CPUStartTime') checkScale(records);
  return { status: 'ok', records, skipped, metric: host.duration };
}

function parseTiming(text, host) {
  try {
    return parse(text, readHost(host));
  } catch (error) {
    return { status: 'hold', reason: error instanceof Hold ? error.reason : 'internal-error' };
  }
}

// Local picker lists numeric streams only. Application names stay out of reports.
export function streams(text) {
  if (!text || text.length > LIMITS.chars) hold('size-limit');
  const head = readRow(text, text.charCodeAt(0) === BOM ? 1 : 0, LIMITS.columns);
  const names = head.cells.map(name => name.toLowerCase());
  const clock = [...CLOCK_UNITS.keys()].find(k => names.includes(k.toLowerCase()));
  const duration = DURATIONS.find(k => names.includes(k.toLowerCase()));
  if (!clock || !duration) hold('missing-column');
  const columns = mapColumns(head.cells, {clock,duration});
  const choices = new Map();
  let count = 0;
  for (let pos = head.next; pos < text.length;) {
    if (++count > LIMITS.rows) hold('row-limit');
    const {cells,next} = readRow(text,pos,names.length);
    if (cells.length !== names.length) hold('cell-count');
    pos = next;
    const pid = Number(cells[columns.pid]), swapChain = cells[columns.swapChain];
    if (!Number.isInteger(pid) || pid < 1 || pid > 0xffffffff || !ADDRESS.test(swapChain)) continue;
    const id = pid + '/' + swapChain;
    if (!choices.has(id)) choices.set(id,{pid,swapChain,clock,duration,count:0});
    if (choices.size > 512) hold('stream-limit');
    choices.get(id).count++;
  }
  if (!choices.size) hold('no-matching-rows');
  return [...choices.values()].sort((a,b)=>b.count-a.count);
}
export { parseTiming };
