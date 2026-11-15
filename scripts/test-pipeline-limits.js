'use strict';
// Input cut markers and the bounded wait for a preceding step's log. No model, API or operating history is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { test, after } = require('node:test');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-pipeline-limits-'));
process.env.APPDATA = root;
process.env.LOCALAPPDATA = root;
after(() => fs.rmSync(root, { recursive: true, force: true }));

const delegatorPath = require.resolve('../src/core/delegator');
let lastPrompt;
require.cache[delegatorPath] = { id: delegatorPath, loaded: true, exports: {
  delegate: async (input) => { lastPrompt = input.prompt; return { model: 'fixture', content: 'ok' }; },
} };
const { executeAiStep, PREVIOUS_LOG_LIMIT } = require('../src/core/pipeline-internal-steps');
const { createRunLogs, LOG_CAP_PREFIX } = require('../src/core/pipeline-run-logs');
const graph = require('../src/core/pipeline-state-graph');
const { capture } = require('../src/core/pipeline-graph-adapter');
const { keepTail } = require('../src/core/text-tail');

async function aiStep(log) {
  const logged = [];
  const run = { record: { runId: crypto.randomUUID() }, cancelled: false, abort: new AbortController() };
  lastPrompt = undefined;
  const code = await executeAiStep({ inputFrom: 'previousLog', promptTemplate: 'Q:{{input}}:END' }, 1, run, {}, {
    appendLog: (_id, _i, chunk, stream) => logged.push({ chunk, stream }), readStepInput: async () => log, substituteVars: (s) => s,
  });
  return { code, prompt: lastPrompt, logged };
}
const notice = (text) => /^Q:\[hub\] 이전 단계 로그 (\d+)자 중 앞 (\d+)자를 생략하고 마지막 (\d+)자만 전달합니다\.(.*)\n/.exec(text);

test('an AI step passes a preceding log up to the limit unchanged and unmarked', async () => {
  assert.equal(PREVIOUS_LOG_LIMIT, 60000);
  for (const log of ['', '한글\r\n줄바꿈 $& $1 {{input}}', 'x'.repeat(60000)]) {
    const r = await aiStep(log);
    assert.equal(r.code, 0);
    assert.equal(r.prompt, `Q:${log}:END`);
    assert.equal(r.logged.some((l) => /생략/.test(l.chunk)), false);
  }
});

test('one unit over the limit is cut from the front and the amount is stated in the input and the step log', async () => {
  const log = 'A' + '가\n$&'.repeat(15000); // 60001 units: Korean, line breaks and a replacement pattern
  assert.equal(log.length, 60001);
  const r = await aiStep(log);
  const m = notice(r.prompt);
  assert.ok(m, 'the prompt starts with the omission notice');
  assert.deepEqual(m.slice(1, 4).map(Number), [60001, 1, 60000]);
  assert.equal(m[4], '');
  assert.equal(r.prompt.slice(m[0].length), log.slice(1) + ':END'); // the last 60000 units, unchanged
  assert.ok(r.logged.some((l) => l.stream === 'stderr' && /앞 1자를 생략/.test(l.chunk)));
});

test('the count covers a larger cut, a cut inside a surrogate pair, and a log file that was itself capped', async () => {
  let r = await aiStep('x'.repeat(100000));
  assert.deepEqual(notice(r.prompt).slice(1, 4).map(Number), [100000, 40000, 60000]);
  r = await aiStep('ab\u{1F600}' + 'y'.repeat(59999)); // the cut would land between the two halves of the emoji
  const m = notice(r.prompt);
  assert.deepEqual(m.slice(1, 4).map(Number), [60003, 4, 59999]);
  assert.equal(r.prompt.slice(m[0].length), 'y'.repeat(59999) + ':END');
  r = await aiStep(LOG_CAP_PREFIX + '2MB만 표시합니다\r\n' + 'z'.repeat(70000));
  assert.match(notice(r.prompt)[4], /로그 파일 자체도 커서/);
});

test('keepTail reports what it used and what it left out at the boundaries', () => {
  assert.deepEqual(keepTail('', 5), { text: '', omitted: 0, total: 0 });
  assert.deepEqual(keepTail('12345', 5), { text: '12345', omitted: 0, total: 5 });
  assert.deepEqual(keepTail('123456', 5), { text: '23456', omitted: 1, total: 6 });
  assert.deepEqual(keepTail(null, 5), { text: '', omitted: 0, total: 0 });
});

test('a graph step records how much of its output did not fit into last.output', async () => {
  const g = { version: 1, entry: 'a', initialState: {}, nodes: [{ id: 'a', kind: 'step', step: { type: 'delay', name: 'd', ms: 1 }, next: 'end' }, { id: 'end', kind: 'end' }] };
  const last = async (r) => (await graph.execute(g, { executeStep: async () => r })).checkpoint.data.last;
  assert.equal(graph.OUTPUT_LIMIT, 12000);
  let l = await last({ exitCode: 0, output: 'o'.repeat(12000) });
  assert.equal(l.output.length, 12000); assert.equal('outputOmitted' in l, false);
  l = await last({ exitCode: 0, output: 'H' + '나'.repeat(12000) });
  assert.equal(l.output, '나'.repeat(12000)); assert.equal(l.outputOmitted, 1);
  l = await last({ exitCode: 0, output: 'o'.repeat(12000), outputTotal: 50000 }); // the live capture already rolled
  assert.equal(l.outputOmitted, 38000);
  l = await last({ exitCode: 0, output: '' });
  assert.equal(l.output, ''); assert.equal('outputOmitted' in l, false);
});

test('the live graph capture keeps the tail and counts everything written', () => {
  const c = { text: '', total: 0 };
  capture(c, 'a'.repeat(12000)); assert.deepEqual([c.text.length, c.total], [12000, 12000]);
  capture(c, 'b'); assert.deepEqual([c.text.length, c.total, c.text.at(-1), c.text[0]], [12000, 12001, 'b', 'a']);
  capture(c, '끝\n'.repeat(10000)); assert.deepEqual([c.text.length, c.total], [12000, 32001]);
  assert.equal(c.text, '끝\n'.repeat(6000));
});

// ---- preceding log write: normal flush, error, a device that never answers, cancel while waiting ----

function logs(inputWaitMs) {
  return createRunLogs({ root: path.join(root, 'logs'), emit: () => {}, onChunk: () => {}, inputWaitMs });
}
const within = async (ms, promise) => {
  const t0 = Date.now();
  const out = await promise.then((v) => ({ v }), (e) => ({ e }));
  out.ms = Date.now() - t0;
  assert.ok(out.ms < ms, `settled in ${out.ms}ms, limit ${ms}ms`);
  return out;
};

test('a normal write is flushed before the log is read, and the stream stays open for the run', { timeout: 5000 }, async () => {
  const l = logs(2000), id = crypto.randomUUID();
  l.appendLog(id, 0, '첫 줄\r\n', 'stdout'); l.appendLog(id, 0, 'second $&\r\n', 'stdout');
  const out = await within(1500, l.readStepInput(id, 0));
  assert.equal(out.v, '첫 줄\r\nsecond $&\r\n');
  l.appendLog(id, 0, 'later\r\n', 'stdout'); // still writable after the wait
  assert.equal((await l.readStepInput(id, 0)).endsWith('later\r\n'), true);
  await new Promise((resolve) => l.fileStreams.get(`${id}:0`).end(resolve));
  l.flushLogBuffer(id);
});

test('a write error is returned as that error', { timeout: 5000 }, async () => {
  const l = logs(2000), id = crypto.randomUUID();
  l.fileStreams.set(`${id}:0`, { write: (_c, cb) => setImmediate(() => cb(Object.assign(new Error('disk full'), { code: 'ENOSPC' }))), end() {} });
  const out = await within(1500, l.readStepInput(id, 0));
  assert.equal(out.e.code, 'ENOSPC');
});

test('a write that never calls back ends in a bounded failure with the reason, and the stored log is kept', { timeout: 5000 }, async () => {
  const l = logs(300), id = crypto.randomUUID();
  fs.mkdirSync(l.logDir(id), { recursive: true }); fs.writeFileSync(path.join(l.logDir(id), '0.log'), 'partial');
  let calls = 0;
  l.fileStreams.set(`${id}:0`, { write() { calls++; }, end() {} });
  const out = await within(1500, l.readStepInput(id, 0));
  assert.ok(out.ms >= 250, `waited ${out.ms}ms`);
  assert.match(out.e.message, /0\.3초 동안 진행되지 않았습니다/);
  assert.equal(calls, 1);
  assert.equal(fs.readFileSync(path.join(l.logDir(id), '0.log'), 'utf8'), 'partial');
});

test('cancelling while waiting returns at once without reading a partial log', { timeout: 5000 }, async () => {
  const l = logs(4000), id = crypto.randomUUID(), abort = new AbortController();
  l.fileStreams.set(`${id}:0`, { write() {}, end() {} });
  setTimeout(() => abort.abort(), 100);
  const out = await within(1000, l.readStepInput(id, 0, { signal: abort.signal }));
  assert.equal(out.v, '');
  assert.equal((await within(200, l.readStepInput(id, 0, { signal: abort.signal }))).v, ''); // already cancelled: no wait at all
});

test('an AI step whose preceding log never flushes fails without calling the model; a cancelled one stops', { timeout: 5000 }, async () => {
  const l = logs(200), id = crypto.randomUUID();
  l.fileStreams.set(`${id}:0`, { write() {}, end() {} });
  const deps = { appendLog: () => {}, readStepInput: l.readStepInput, substituteVars: (s) => s };
  const step = { inputFrom: 'previousLog', promptTemplate: '{{input}}' };
  lastPrompt = undefined;
  await assert.rejects(executeAiStep(step, 1, { record: { runId: id }, cancelled: false, abort: new AbortController() }, {}, deps), /진행되지 않았습니다/);
  assert.equal(lastPrompt, undefined);
  const run = { record: { runId: id }, cancelled: false, abort: new AbortController() };
  setTimeout(() => { run.cancelled = true; run.abort.abort(); }, 50);
  assert.equal((await within(1000, executeAiStep(step, 1, run, {}, deps))).v, -1);
  assert.equal(lastPrompt, undefined);
});

// ---- the real run path: stream -> file -> next step, and the graph capture ----

test('a real linear run marks a cut log for the AI step and a real graph run records the cut output', { timeout: 15000 }, async () => {
  const downstream = require.resolve('../src/core/downstream');
  let size = 60001;
  require.cache[downstream] = { id: downstream, loaded: true, exports: {
    callTool: async () => ({ content: [{ type: 'text', text: 'M'.repeat(size) }] }),
  } };
  const pipeline = require('../src/core/pipeline');
  const finish = async (runId) => {
    for (let i = 0; i < 500 && pipeline.runStatus(runId).status === 'running'; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    return pipeline.runStatus(runId);
  };
  const linear = pipeline.save({ name: 'limits linear', steps: [
    { type: 'mcp-tool', name: 'produce', server: 'fixture', tool: 'sample' },
    { type: 'ai', name: 'consume', inputFrom: 'previousLog', promptTemplate: '{{input}}' },
  ] });
  lastPrompt = undefined;
  let status = await finish(pipeline.start(linear.id).runId);
  assert.equal(status.status, 'succeeded');
  const m = /^\[hub\] 이전 단계 로그 (\d+)자 중 앞 (\d+)자를 생략하고 마지막 60000자만 전달합니다\.\n/.exec(lastPrompt);
  assert.ok(m, 'notice present in the real prompt');
  assert.equal(Number(m[1]) - Number(m[2]), 60000);
  assert.equal(lastPrompt.length, m[0].length + 60000);
  assert.match(pipeline.readLog(status.runId, 1), /앞 \d+자를 생략/);

  size = 13000;
  const graphed = pipeline.save({ name: 'limits graph', graph: { version: 1, entry: 't', initialState: {}, nodes: [
    { id: 't', kind: 'step', step: { type: 'mcp-tool', name: 'produce', server: 'fixture', tool: 'sample' }, next: 'end' }, { id: 'end', kind: 'end' }] } });
  status = await finish(pipeline.start(graphed.id).runId);
  assert.equal(status.status, 'succeeded');
  const last = status.graphCheckpoint.data.last;
  assert.equal(last.output.length, 12000);
  assert.ok(last.outputOmitted >= 1000, `outputOmitted ${last.outputOmitted}`);
  assert.match(pipeline.readLog(status.runId, 0), /그래프 상태\(last\.output\)에 담지 않았습니다/);
});

test('a run whose log file never finishes closing still ends, with the reason recorded', { timeout: 5000 }, async () => {
  const { Writable } = require('node:stream');
  const stuck = new Writable({ write() { /* the device never answers */ } });
  const id = crypto.randomUUID();
  const record = { runId: id, steps: [{ name: 'only', type: 'delay', status: 'pending' }] };
  const fileStreams = new Map([[`${id}:0`, stuck]]);
  stuck.write('pending chunk');
  const active = new Map([[id, { record }]]);
  const persisted = [];
  const lifecycle = require('../src/core/pipeline-run-lifecycle');
  const out = await within(2000, lifecycle.execute({ id: 'p', name: 'p', steps: [{ type: 'delay', name: 'only', ms: 1 }] }, { record, cancelled: false }, {
    tryGetProject: () => undefined, executeStep: async () => 0, markRemainingSkipped: () => {}, appendLog: () => {}, emit: () => {},
    persistRun: (r) => persisted.push(r.status), active, flushLogBuffer: () => {}, logBuffers: new Map(), fileStreams, logCloseWaitMs: 300,
  }));
  assert.equal(out.e, undefined);
  assert.ok(out.ms >= 250, `waited ${out.ms}ms`);
  assert.equal(record.status, 'succeeded');
  assert.match(record.warnings[0], /made no progress closing for 0\.3s/);
  assert.equal(active.has(id), false);
  assert.equal(fileStreams.size, 0);
  assert.equal(stuck.destroyed, true);
});

test('a backlog that keeps draining is not cut off; only a stall ends the wait', { timeout: 8000 }, async () => {
  const l = logs(200), id = crypto.randomUUID();
  let left = 5, done;
  const slow = { get writableLength() { return left; }, write(_c, cb) { done = cb; }, end() {} };
  const drain = setInterval(() => { if (--left === 0) { clearInterval(drain); done(); } }, 150); // 750 ms in all, each tick inside the 200 ms window
  l.fileStreams.set(`${id}:0`, slow);
  fs.mkdirSync(l.logDir(id), { recursive: true }); fs.writeFileSync(path.join(l.logDir(id), '0.log'), 'drained');
  const out = await within(3000, l.readStepInput(id, 0));
  assert.equal(out.v, 'drained');
  assert.ok(out.ms >= 600, `waited ${out.ms}ms`);
});

test('a log write that answers after the run was closed does not bring the run back as a failed log', { timeout: 8000 }, async () => {
  const id = crypto.randomUUID(), dir = path.join(root, 'late', id);
  fs.mkdirSync(dir, { recursive: true });
  let release;
  const slowFs = { ...fs, write: (...args) => { release = () => fs.write(...args); }, writev: (...args) => { release = () => fs.writev(...args); } };
  const warnings = [], events = [];
  const l = createRunLogs({ root: path.join(root, 'late'), emit: (c, p) => events.push(p), onChunk: () => {}, onWarning: (_i, t) => warnings.push(t), inputWaitMs: 200 });
  const stream = fs.createWriteStream(path.join(dir, '0.log'), { flags: 'a', fs: slowFs });
  stream.on('error', () => { l.fileStreams.set(`${id}:0`, 'REVIVED'); warnings.push('revived'); }); // stands in for the run's own listener
  l.fileStreams.set(`${id}:0`, stream);
  stream.write('pending');
  const record = { runId: id, steps: [{ name: 'only', type: 'delay', status: 'pending' }] };
  await require('../src/core/pipeline-run-lifecycle').execute({ id: 'p', name: 'p', steps: [{ type: 'delay', name: 'only', ms: 1 }] }, { record, cancelled: false }, {
    tryGetProject: () => undefined, executeStep: async () => 0, markRemainingSkipped: () => {}, appendLog: () => {}, emit: () => {},
    persistRun: () => {}, active: new Map(), flushLogBuffer: l.flushLogBuffer, logBuffers: l.logBuffers, fileStreams: l.fileStreams, logCloseWaitMs: 200,
  });
  assert.equal(record.status, 'succeeded');
  release?.();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(l.fileStreams.has(`${id}:0`), false);
  assert.deepEqual(warnings, []);
  assert.equal(l.logBuffers.has(id), false);
});

test('no notice is written when the template does not take the input', async () => {
  const logged = [];
  lastPrompt = undefined;
  await executeAiStep({ inputFrom: 'previousLog', promptTemplate: 'fixed question' }, 1, { record: { runId: crypto.randomUUID() }, cancelled: false, abort: new AbortController() }, {}, {
    appendLog: (_id, _i, chunk) => logged.push(chunk), readStepInput: async () => 'x'.repeat(70000), substituteVars: (s) => s,
  });
  assert.equal(lastPrompt, 'fixed question');
  assert.equal(logged.some((c) => /생략/.test(c)), false);
});
