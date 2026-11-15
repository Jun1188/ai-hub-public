'use strict';
// 우편함 ↔ Herdr 동기화의 상태 규칙. Herdr는 가짜다(실 CLI·에이전트·서버를 띄우지 않는다) — 실 CLI 호환성의 증거가 아니다.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-herdr-sync-'));
const bus = require('../src/core/harness-bridge/harness-bus');
const sync = require('../src/core/harness-bridge/herdr-sync');
let passed = 0, failed = 0;
async function check(name, fn) { try { await fn(); passed++; } catch (e) { failed++; console.error(`✗ ${name}: ${e.stack || e.message}`); } }

// 가짜 Herdr: 에이전트 하나의 상태·화면과 영수증 저장소. onPrompt로 "에이전트가 한 일"을 흉내 낸다.
function world(name) {
  const w = { deps: { dataDir: path.join(scratch, name), pollMs: 5 }, agent: { agent: 'codex', agent_status: 'idle', interactive_ready: true, pane_id: 'w1:p1', terminal_id: 't1' },
    screen: '› ready', prompts: [], jobs: new Map(), offline: null, gate: null, outcome: { state: 'succeeded' }, onPrompt: null };
  w.deps.herdr = {
    session: (v) => v, target: (v) => v,
    cli: async () => { if (w.offline) throw Object.assign(new Error(w.offline), { herdrCode: w.offline }); return { agent: w.agent }; },
    ready: async () => (w.gate ? { ok: false, reason: w.gate, agent: w.agent } : { ok: true, agent: w.agent }),
    inspect: async () => w.screen,
    submit: (input) => {
      if (w.jobs.has(input.requestId)) return w.jobs.get(input.requestId);
      w.prompts.push(input); const job = { id: input.requestId, state: 'running' }; w.jobs.set(input.requestId, job);
      Promise.resolve(w.onPrompt && w.onPrompt(input)).then(() => Object.assign(job, w.outcome));
      return job;
    },
    status: (id) => { if (!w.jobs.has(id)) throw Object.assign(new Error('no receipt'), { code: 'ENOENT' }); return w.jobs.get(id); },
  };
  return w;
}
const ask = (w, extra = {}) => bus.send({ from: 'claude-code', to: 'codex', kind: 'ask', topic: 'sum', body: 'add 2 and 3', ...extra }, w.deps);
const boxOf = (w, who) => bus.inbox(who, { limit: 100 }, w.deps);
const bound = async (name) => { const w = world(name); await sync.bind({ harness: 'codex', session: 's1', agent: 'hub-codex' }, w.deps); return w; };

(async () => {
  await check('bind: agent kind must match the harness; pane ids are not names', async () => {
    const w = world('bind');
    await assert.rejects(sync.bind({ harness: 'claude-code', session: 's1', agent: 'hub-codex' }, w.deps), /not claude/);
    await assert.rejects(sync.bind({ harness: 'codex', session: 's1', agent: 'w1:p1' }, w.deps), /agent name/);
    const r = await sync.bind({ harness: 'codex', session: 's1', agent: 'hub-codex' }, w.deps);
    assert.equal(r.terminal, 't1');
    assert.deepEqual(Object.keys(await sync.routes(w.deps)), ['codex']);
    await assert.rejects(sync.deliver((await bus.send({ from: 'codex', to: 'claude-code', topic: 't', body: 'b' }, w.deps)).id, {}, w.deps), /not bound/);
  });

  await check('ask → typed once → the agent answers on the bus → answered; calling again never types twice', async () => {
    const w = await bound('answer'), sent = await ask(w, { fromSession: 'abcd' }).catch(() => ask(w));
    w.onPrompt = () => bus.send({ from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re: sum', body: '5', replyTo: sent.id, hops: 1 }, w.deps);
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'answered');
    assert.equal(w.prompts.length, 1);
    assert.match(w.prompts[0].prompt, new RegExp(`replyTo ${sent.id}`));
    assert.match(w.prompts[0].prompt, /add 2 and 3/);
    assert.equal(w.prompts[0].requestId, sync.requestId(sent.id, 1));
    const reply = (await boxOf(w, 'claude-code')).find((m) => m.replyTo === sent.id);
    assert.equal(reply.id, r.herdr.resultId);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'answered');
    assert.equal((await sync.status(sent.id, w.deps)).herdr.state, 'answered');
    assert.equal(w.prompts.length, 1);
    assert.equal((await boxOf(w, 'claude-code')).filter((m) => m.from === 'ai-hub').length, 0);
  });

  await check('turn ends without a bus answer → completed + one unverified screen excerpt to the sender, drive paths removed', async () => {
    const w = await bound('excerpt'), sent = await ask(w);
    w.screen = 'thinking\nwrote C:\\Users\\someone\\out.txt\nSUM 5';
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'completed');
    await sync.status(sent.id, w.deps); await sync.deliver(sent.id, {}, w.deps);
    const notes = (await boxOf(w, 'claude-code')).filter((m) => m.from === 'ai-hub');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].kind, 'notify');
    assert.match(notes[0].body, /검증하지 않은 화면 발췌/);
    assert.match(notes[0].body, /SUM 5/);
    assert.ok(!/someone/.test(notes[0].body));
    assert.equal(w.prompts.length, 1);
  });

  await check('not ready (trust, sign-in, busy): nothing typed, waiting; delivered once it is ready', async () => {
    const w = await bound('gate'), sent = await ask(w);
    w.gate = '대상 에이전트가 작업 폴더 신뢰 확인 화면에 있어 전달하지 않았습니다.';
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'waiting'); assert.match(r.herdr.reason, /신뢰 확인/);
    assert.equal(w.prompts.length, 0);
    assert.equal((await boxOf(w, 'claude-code')).length, 0);
    w.gate = null;
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'completed');
    assert.equal(w.prompts.length, 1);
  });

  await check('session off, agent gone, pane replaced: waiting, nothing typed', async () => {
    const w = await bound('offline'), sent = await ask(w);
    w.offline = 'server_not_running';
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.offline, true);
    w.offline = 'agent_not_found';
    assert.match((await sync.deliver(sent.id, {}, w.deps)).herdr.reason, /에이전트가 없습니다/);
    w.offline = null; w.agent = { ...w.agent, terminal_id: 't2' };
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.stale, true); assert.equal(r.herdr.state, 'waiting');
    assert.equal(w.prompts.length, 0);
    await sync.bind({ harness: 'codex', session: 's1', agent: 'hub-codex' }, w.deps);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'completed');
  });

  await check('delivered but completion not observed: outcome-unknown, one notice, no resend; a later bus answer settles it', async () => {
    const w = await bound('unknown'), sent = await ask(w);
    w.outcome = { state: 'outcome-unknown', error: '완료를 확인하지 못했습니다(agent_prompt_stalled).' };
    w.onPrompt = () => { w.agent = { ...w.agent, agent_status: 'working' }; };
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'outcome-unknown');
    assert.equal((await sync.deliver(sent.id, { retry: true }, w.deps)).herdr.state, 'outcome-unknown');
    assert.equal((await sync.status(sent.id, w.deps)).herdr.state, 'outcome-unknown');
    assert.equal(w.prompts.length, 1);
    const notes = (await boxOf(w, 'claude-code')).filter((m) => m.from === 'ai-hub');
    assert.equal(notes.length, 1); assert.match(notes[0].body, /다시 보내지 말고/);
    await bus.send({ from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re: sum', body: '5', replyTo: sent.id, hops: 1 }, w.deps);
    assert.equal((await sync.status(sent.id, w.deps)).herdr.state, 'answered');
  });

  await check('outcome-unknown but the agent is idle again: completed, marked unverified', async () => {
    const w = await bound('unknown-idle'), sent = await ask(w);
    w.outcome = { state: 'outcome-unknown', error: 'timeout' };
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'completed'); assert.equal(r.herdr.unverified, true);
  });

  await check('refused before any input: failed + notice; retry only then, with a new request id', async () => {
    const w = await bound('failed'), sent = await ask(w);
    w.outcome = { state: 'failed', error: 'agent is blocked', code: 'agent_blocked' };
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'failed'); assert.equal(r.herdr.retryable, true);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'failed');
    assert.equal(w.prompts.length, 1);
    w.outcome = { state: 'succeeded' };
    assert.equal((await sync.deliver(sent.id, { retry: true }, w.deps)).herdr.state, 'completed');
    assert.equal(w.prompts.length, 2);
    assert.equal(w.prompts[1].requestId, sync.requestId(sent.id, 2));
    assert.equal((await boxOf(w, 'claude-code')).filter((m) => m.from === 'ai-hub').length, 1);
    const w2 = await bound('failed-unknown'), s2 = await ask(w2);
    w2.outcome = { state: 'failed', error: 'something else', code: null };
    assert.equal((await sync.deliver(s2.id, {}, w2.deps)).herdr.retryable, false);
    assert.equal((await sync.deliver(s2.id, { retry: true }, w2.deps)).herdr.state, 'failed');
    assert.equal(w2.prompts.length, 1);
  });

  await check('blocked after delivery: reported as blocked, the Hub does not answer for the user', async () => {
    const w = await bound('blocked'), sent = await ask(w);
    w.outcome = { state: 'succeeded', result: { agent: { agent_status: 'blocked' } } };
    const r = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(r.herdr.state, 'blocked');
    assert.equal((await boxOf(w, 'claude-code')).length, 0);
  });

  await check('receipt missing after a crash before submission: treated as not sent, then delivered once', async () => {
    const w = await bound('crash'), sent = await ask(w);
    const found = await bus.find(sent.id, w.deps);
    found.env.herdr = { state: 'delivering', requestId: sync.requestId(sent.id, 1), attempt: 1 };
    await bus.write(found.file, found.env);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'waiting');
    assert.equal(w.prompts.length, 0);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'completed');
    assert.equal(w.prompts.length, 1);
  });

  await check('hop limit, session address, hourly cap, secrets', async () => {
    const w = await bound('guards');
    await assert.rejects(sync.deliver((await ask(w, { hops: 2 })).id, {}, w.deps), /hop limit/);
    const note = await bus.send({ from: 'claude-code', to: 'codex', kind: 'notify', topic: 'fyi', body: 'done', hops: 2 }, w.deps);
    assert.equal((await sync.deliver(note.id, {}, w.deps)).herdr.state, 'completed');
    assert.match(w.prompts[0].prompt, /답할 필요 없다/);
    const capped = await ask(w);
    await assert.rejects(sync.deliver(capped.id, {}, { ...w.deps, hourlyCap: 1 }), /hourly/);
    assert.equal(w.prompts.length, 1);
    await assert.rejects(bus.send({ from: 'claude-code', to: 'codex', topic: 't', body: ['api', 'key'].join('_') + '=' + 'sk-' + 'a'.repeat(40) }, w.deps), /secret/);
  });

  await check('late bus answer after a screen excerpt: completed is promoted to answered, once', async () => {
    const w = await bound('late'), sent = await ask(w);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'completed');
    assert.equal((await sync.status(sent.id, w.deps)).herdr.state, 'completed');
    const reply = await bus.send({ from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re: sum', body: '5', replyTo: sent.id, hops: 1 }, w.deps);
    const viaStatus = await sync.status(sent.id, w.deps);
    assert.equal(viaStatus.herdr.state, 'answered'); assert.equal(viaStatus.herdr.resultId, reply.id); assert.equal(viaStatus.herdr.late, true);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'answered');
    assert.equal(w.prompts.length, 1);
    // the same promotion through deliver(), and after the receiver archived the message
    const second = await ask(w); await sync.deliver(second.id, {}, w.deps); await bus.ack('codex', second.id, w.deps);
    await bus.send({ from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re: sum', body: '5', replyTo: second.id, hops: 1 }, w.deps);
    assert.equal((await sync.deliver(second.id, {}, w.deps)).herdr.state, 'answered');
    // an answer to a different message does not count
    const third = await ask(w); await sync.deliver(third.id, {}, w.deps);
    assert.equal((await sync.status(third.id, w.deps)).herdr.state, 'completed');
  });

  await check('late answer must be a result between the same harnesses and sessions; the returned state carries the notice id', async () => {
    const A = 'a'.repeat(16), B = 'b'.repeat(16), C = 'c'.repeat(16);
    const w = await bound('late-strict'), sent = await ask(w, { fromSession: A });
    const done = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(done.herdr.state, 'completed');
    assert.ok(done.herdr.reportId, 'the view returned right after the notice already has its id');
    const env = (await bus.find(sent.id, w.deps)).env, dir = path.join(w.deps.dataDir, 'harness-bus', 'mailboxes', 'claude-code');
    const forge = (suffix, extra) => { const id = `m-${(Date.now() + 5000).toString(36)}-${suffix}`;
      fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ schemaVersion: 1, id, from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re', body: '5', refs: [], replyTo: sent.id, hops: 1, status: 'queued', createdAt: new Date().toISOString(), toSession: A, ...extra })); return id; };
    forge('00000001', { kind: 'notify' });           // replyTo on something that is not a result
    forge('00000002', { toSession: C });             // a result addressed to another session of the sender
    forge('00000003', { toSession: undefined });     // a result that names no session although the ask did
    forge('00000004', { from: 'antigravity' });      // a result from a different harness
    assert.equal((await sync.status(sent.id, w.deps)).herdr.state, 'completed');
    assert.equal(env.fromSession, A);
    const good = forge('00000005', {});
    const up = await sync.status(sent.id, w.deps);
    assert.equal(up.herdr.state, 'answered'); assert.equal(up.herdr.resultId, good);
    // the receiving side: an ask addressed to one session is answered only by that session
    const w2 = await bound('late-tosession'); await sync.bind({ harness: 'codex', session: 's1', agent: 'hub-codex', workSession: B }, w2.deps);
    const s2 = await ask(w2, { toSession: B }); await sync.deliver(s2.id, {}, w2.deps);
    const dir2 = path.join(w2.deps.dataDir, 'harness-bus', 'mailboxes', 'claude-code');
    const put = (suffix, fromSession) => { const id = `m-${(Date.now() + 5000).toString(36)}-${suffix}`;
      fs.writeFileSync(path.join(dir2, id + '.json'), JSON.stringify({ schemaVersion: 1, id, from: 'codex', to: 'claude-code', kind: 'result', topic: 'Re', body: '5', refs: [], replyTo: s2.id, hops: 1, status: 'queued', createdAt: new Date().toISOString(), fromSession })); return id; };
    put('00000006', C);
    assert.equal((await sync.status(s2.id, w2.deps)).herdr.state, 'completed');
    const ok = put('00000007', B);
    assert.equal((await sync.status(s2.id, w2.deps)).herdr.resultId, ok);
  });

  await check('rebinding after delivery: the result is read only from the pane the message was typed into', async () => {
    const w = await bound('retarget'), sent = await ask(w);
    w.screen = 'OLD PANE ANSWER 5';
    w.outcome = { state: 'outcome-unknown', error: 'timeout' };
    w.onPrompt = () => { w.agent = { ...w.agent, agent_status: 'working' }; };
    const first = await sync.deliver(sent.id, {}, w.deps);
    assert.equal(first.herdr.state, 'outcome-unknown');
    assert.equal(first.herdr.pane, 'w1:p1'); assert.equal(first.herdr.terminal, 't1');
    // the name now points at another pane/terminal that is idle and shows something else
    w.agent = { ...w.agent, agent_status: 'idle', pane_id: 'w1:p9', terminal_id: 't9' }; w.screen = 'NEW PANE UNRELATED SECRET-LOOKING TEXT';
    await sync.bind({ harness: 'codex', session: 's1', agent: 'hub-codex' }, w.deps);
    const after = await sync.status(sent.id, w.deps);
    assert.equal(after.herdr.state, 'outcome-unknown'); assert.equal(after.herdr.targetGone, true);
    assert.equal(after.herdr.pane, 'w1:p1');
    const notes = (await boxOf(w, 'claude-code')).filter((m) => m.from === 'ai-hub');
    assert.equal(notes.length, 1); assert.ok(!notes.some((m) => /NEW PANE/.test(m.body)));
    // turn finished normally, then the pane was replaced before the Hub looked: no excerpt from the new pane
    const w2 = await bound('retarget-done'), s2 = await ask(w2);
    w2.onPrompt = () => { w2.agent = { ...w2.agent, pane_id: 'w1:p9', terminal_id: 't9' }; w2.screen = 'NEW PANE'; };
    const done = await sync.deliver(s2.id, {}, w2.deps);
    assert.equal(done.herdr.state, 'completed'); assert.equal(done.herdr.targetGone, true);
    const n2 = (await boxOf(w2, 'claude-code')).filter((m) => m.from === 'ai-hub');
    assert.equal(n2.length, 1); assert.match(n2[0].body, /화면은 읽지 않았습니다/); assert.ok(!/NEW PANE/.test(n2[0].body));
    // unbinding does not break reconciling an already delivered message
    const w3 = await bound('unbound'), s3 = await ask(w3);
    await sync.deliver(s3.id, {}, w3.deps); await sync.unbind('codex', w3.deps);
    assert.equal((await sync.deliver(s3.id, {}, w3.deps)).herdr.state, 'completed');
    assert.equal(w3.prompts.length, 1);
  });

  await check('long body is read from the inbox, not typed', async () => {
    const w = await bound('long'), sent = await ask(w, { body: 'x'.repeat(7000) });
    await sync.deliver(sent.id, {}, w.deps);
    assert.ok(w.prompts[0].prompt.length < 1000);
    assert.match(w.prompts[0].prompt, /bus_inbox\(for: codex\)/);
  });

  await check('cancel: only before typing; an archived message is never typed', async () => {
    const w = await bound('cancel'), a = await ask(w), b = await ask(w), c = await ask(w);
    assert.equal((await sync.cancel(a.id, w.deps)).cancelled, true);
    assert.equal((await sync.deliver(a.id, {}, w.deps)).herdr.state, 'cancelled');
    await sync.deliver(b.id, {}, w.deps);
    const late = await sync.cancel(b.id, w.deps);
    assert.equal(late.cancelled, false); assert.match(late.message, /멈추지 않습니다/);
    await bus.ack('codex', c.id, w.deps);
    assert.equal((await sync.deliver(c.id, {}, w.deps)).herdr, null);
    assert.equal(w.prompts.length, 1);
  });

  await check('the receiver acks while the task runs: state still lands on the archived envelope', async () => {
    const w = await bound('acked'), sent = await ask(w);
    w.onPrompt = () => bus.ack('codex', sent.id, w.deps);
    assert.equal((await sync.deliver(sent.id, {}, w.deps)).herdr.state, 'completed');
    assert.equal((await bus.inbox('codex', { archived: true }, w.deps))[0].herdr.state, 'completed');
  });

  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(`herdr-sync: ${passed} passed, ${failed} failed (fake Herdr; not evidence of real CLI compatibility)`);
  if (failed) process.exitCode = 1;
})();
