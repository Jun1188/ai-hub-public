'use strict';
// 리소스 제작실 공급자 선택: ComfyUI 상태·시작, voicebox MCP 등록·연결·도구 선택. DOM과 브리지는 대역이며 실제 서버·MCP를 부르지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(state) {
  const els = new Map(), calls = [];
  const el = (id) => {
    if (!els.has(id)) els.set(id, { id, value: '', hidden: false, textContent: '', innerHTML: '', disabled: false, listeners: {},
      addEventListener(type, fn) { this.listeners[type] = fn; }, focus() { calls.push(['focus', id]); }, scrollIntoView() { calls.push(['scroll', id]); },
      querySelectorAll: () => [], append() {} });
    return els.get(id);
  };
  const hub = {
    localStatus: async () => ({ comfy: state.comfy }),
    localStartComfy: async () => { calls.push(['startComfy']); state.comfy.running = true; return {}; },
    dsList: async () => state.servers.map((s) => ({ ...s })),
    dsAdd: async (name, spec) => { calls.push(['dsAdd', name, spec]); state.servers.push({ name, connected: false }); },
    dsConnect: async (name) => { calls.push(['dsConnect', name]); const s = state.servers.find((x) => x.name === name); if (!state.appRunning) throw new Error('fetch failed'); s.connected = true; },
    dsTools: async () => [{ name: 'voicebox.speak', inputSchema: {} }, { name: 'voicebox.transcribe', inputSchema: {} }],
  };
  el('cr-provider').value = state.provider;
  el('cr-args').value = '{"prompt":"게임 UI용 배경 이미지"}';
  const ctx = {
    window: { hub, creationStudio: {}, gamePipeline: {} },
    $: el, esc: (s) => String(s), toast: (m) => calls.push(['toast', m]), hubGo: (...a) => calls.push(['hubGo', ...a]),
    call: async (fn, ...args) => { if (typeof fn !== 'function') throw new Error('fn is not a function'); return fn(...args); },
    document: { querySelectorAll: () => [], querySelector: (sel) => el(sel) },
    setInterval: () => 0, crypto: { randomUUID: () => 'id' }, JSON,
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/tabs/creation-resources.js'), 'utf8'), ctx);
  return { el, calls, change: () => el('cr-provider').listeners.change(), act: () => el('cr-provider-action').listeners.click() };
}

(async () => {
  let checks = 0;
  // ComfyUI: 설치됨·꺼짐 → MCP 입력을 숨기고 시작 버튼, 누르면 시작 후 실행 중 안내
  let h = harness({ provider: 'comfyui', comfy: { installed: true, running: false, version: 'v0.31.1', url: 'http://127.0.0.1:8188' }, servers: [] });
  await h.change();
  assert.equal(h.el('cr-mcp-fields').hidden, true); assert.match(h.el('cr-provider-status').textContent, /서버 꺼짐/);
  assert.equal(h.el('cr-provider-action').hidden, false); assert.equal(h.el('cr-provider-action').textContent, 'ComfyUI 서버 시작'); checks += 4;
  await h.act();
  assert.ok(h.calls.some((c) => c[0] === 'startComfy')); assert.match(h.el('cr-provider-status').textContent, /실행 중/); checks += 2;
  await h.act(); assert.ok(h.calls.some((c) => c[0] === 'focus' && c[1] === 'cr-comfy-workflow')); checks++;

  // ComfyUI 미설치 → 로컬 런타임 화면으로 안내
  h = harness({ provider: 'comfyui', comfy: { installed: false }, servers: [] });
  await h.change(); await h.act();
  assert.deepEqual(h.calls.find((c) => c[0] === 'hubGo'), ['hubGo', 'delegate', 'local-runtime-status']); checks++;

  // voicebox: 미등록 → 등록 버튼 → 앱이 꺼져 있으면 오류가 드러나고 등록은 남는다
  const vstate = { provider: 'voicebox', comfy: {}, servers: [{ name: 'unity', connected: false }], appRunning: false };
  h = harness(vstate);
  await h.change();
  assert.equal(h.el('cr-mcp-fields').hidden, false); assert.match(h.el('cr-provider-status').textContent, /등록되어 있지 않습니다/); checks += 2;
  await h.act(); assert.ok(h.calls.some((c) => c[0] === 'toast' && /fetch failed/.test(c[1]))); checks++;
  const add = h.calls.find((c) => c[0] === 'dsAdd');
  assert.equal(add[1], 'voicebox'); assert.deepEqual({ ...add[2] }, { type: 'http', url: 'http://127.0.0.1:17493/mcp/', enabled: true }); checks += 3;
  await h.change(); assert.match(h.el('cr-provider-status').textContent, /연결 안 됨/); checks++;
  // 앱을 켠 뒤 연결 → 서버·도구가 선택되고 이미지용 기본 입력이 대사 입력으로 바뀐다
  vstate.appRunning = true; await h.act();
  assert.equal(h.el('cr-server').value, 'voicebox'); assert.equal(h.el('cr-tool').value, 'voicebox.speak');
  assert.deepEqual(JSON.parse(h.el('cr-args').value), { text: '안녕하세요. 게임 내레이션 예시입니다.' }); assert.match(h.el('cr-provider-status').textContent, /연결됨/); checks += 4;

  // 이미지 공급자로 돌아가면 상태 줄과 버튼을 지운다
  h.el('cr-provider').value = 'gpt-image'; await h.change();
  assert.equal(h.el('cr-provider-status').textContent, ''); assert.equal(h.el('cr-provider-action').hidden, true); checks += 2;

  console.log('Creation providers: ' + checks + ' checks passed; no ComfyUI, voicebox or MCP server contacted');
})().catch((e) => { console.error(e); process.exitCode = 1; });
