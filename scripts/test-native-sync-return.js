'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { create } = require('../src/core/native-sync');
const fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-native-sync-return-'));
const id = '9cdbeab9-254c-4df4-ae66-099661e8eb0b';
let serial = 0, passed = 0;
function fixture({ options = {}, receipt = {}, state = {}, throws = false } = {}) {
  const root = path.join(fixtures, String(++serial));
  fs.mkdirSync(root);
  const marker = path.join(root, 'manual-sync-state.local.json');
  const prior = { phase: 'blocked', message: 'Waiting for Hub to exit.', at: Date.now() - 10000, ...state };
  fs.writeFileSync(marker, JSON.stringify(prior));
  const before = fs.readFileSync(marker);
  const delivered = { id, commit: 'a'.repeat(40), status: 'verified', profileVerified: true,
    expectedProfileFingerprint: 'f'.repeat(64), needsRecovery: false, launchedPid: process.pid,
    version: '1.32.61', pluginStatus: 'installed', at: new Date(Date.now() - 1000).toISOString(), ...receipt };
  const calls = [];
  const controller = create({ root, returnedId: id, allowVerifiedRecovery: true, currentVersion: '1.32.61',
    packaged: () => true, busy: () => false,
    delivery: () => { if (throws) throw Error('Unreadable receipt'); return delivered; },
    check: async () => { calls.push('check'); }, preflight: async () => { calls.push('preflight'); },
    arm: async () => { calls.push('arm'); }, build: async () => { calls.push('build'); }, wait: async () => {}, ...options });
  return { controller, marker, before, calls };
}
async function rejected(name, settings) {
  const f = fixture(settings);
  assert.equal(f.controller.status().phase, 'blocked', name);
  assert.equal((await f.controller.resume()).phase, 'blocked', name);
  assert.deepEqual(fs.readFileSync(f.marker), f.before, name);
  assert.deepEqual(f.calls, [], name);
  passed++;
}
(async () => {
  const success = fixture();
  assert.equal(success.controller.status().phase, 'complete');
  assert.deepEqual(fs.readFileSync(success.marker), success.before, 'status must stay read-only');
  const done = await success.controller.resume();
  assert.equal(done.phase, 'complete'); assert.equal(done.id, id); assert.equal(done.recoveredFromBlocked, true);
  assert.equal(JSON.parse(fs.readFileSync(success.marker)).phase, 'complete');
  assert.equal((await success.controller.resume()).phase, 'complete');
  assert.deepEqual(success.calls, [], 'recovery must never check, reapply, arm or build');
  passed++;
  for (const [name, receipt] of [
    ['wrong return', { id: '6'.repeat(36) }], ['wrong process', { launchedPid: process.pid + 1 }],
    ['wrong version', { version: '1.32.60' }], ['unverified identity', { profileVerified: false }],
    ['recovery required', { needsRecovery: true }], ['plugin blocked', { pluginStatus: 'blocked' }],
    ['malformed recovery flag', { needsRecovery: 'true' }],
    ['worker incomplete', { status: 'relaunching' }], ['missing fingerprint', { expectedProfileFingerprint: '' }],
    ['invalid commit', { commit: 'not-a-commit' }], ['invalid clock', { at: 'unknown' }],
    ['before request', { at: new Date(Date.now() - 30000).toISOString() }],
    ['future receipt', { at: new Date(Date.now() + 60000).toISOString() }],
  ]) await rejected(name, { receipt });
  await rejected('ordinary startup', { options: { returnedId: undefined } });
  await rejected('source checkout', { options: { packaged: () => false } });
  await rejected('manual opt-in absent', { options: { allowVerifiedRecovery: false } });
  await rejected('corrupt marker', { state: { at: null } });
  await rejected('stale marker', { state: { at: Date.now() - 31 * 60 * 1000 } });
  const oldAt = Date.now() - 2 * 60 * 60 * 1000;
  await rejected('old pair close together', { state: { at: oldAt },
    receipt: { at: new Date(oldAt + 1000).toISOString() } });
  await rejected('another recorded request', { state: { id: 'other', commit: 'b'.repeat(40) } });
  await rejected('unreadable delivery', { throws: true });
  console.log(JSON.stringify({ passed, fixtures, operatingFilesWritten: false, automaticBuilds: 0 }));
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
