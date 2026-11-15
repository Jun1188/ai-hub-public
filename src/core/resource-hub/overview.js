// Herdr처럼 한 화면에서 보는 리소스 현황: 분류마다 쓸 수 있는 도구의 상태와 자산함에 모인 결과물 수.
// 도구 상태 조회가 실패해도 그 도구만 '확인 불가'로 표시하고 나머지는 보여 준다.
'use strict';
const categories = require('./categories');

async function settle(fn) { try { return await fn(); } catch (e) { return { error: String(e.message || e).slice(0, 160) }; } }

async function tools(deps = {}) {
  const [voicebox, local, downstream] = await Promise.all([
    settle(() => (deps.voicebox || require('./voicebox')).status(deps)),
    settle(() => (deps.runtime || require('../local-runtime')).status()),
    settle(() => (deps.downstream || require('../downstream')).listConfigured()),
  ]);
  const comfy = local.comfy || {};
  const servers = Array.isArray(downstream) ? downstream : [];
  const mcp = (re) => servers.filter((s) => re.test(s.name)).map((s) => ({ name: s.name, connected: Boolean(s.connected) }));
  return {
    voicebox: voicebox.error ? { state: 'unknown', error: voicebox.error } : { state: voicebox.reachable ? 'running' : 'stopped', backend: voicebox.backend, gpu: voicebox.gpu, url: voicebox.url },
    comfyui: local.error ? { state: 'unknown', error: local.error } : { state: !comfy.installed ? 'not-installed' : comfy.running ? 'running' : 'stopped', version: comfy.version || null, url: comfy.url || null },
    'image-mcp': { state: mcp(/image|imagen|gpt-image|antigravity/i).length ? 'configured' : 'none', servers: mcp(/image|imagen|gpt-image|antigravity/i) },
    'blender-mcp': { state: mcp(/blender/i).length ? 'configured' : 'none', servers: mcp(/blender/i) },
    'herdr-agent': { state: 'available' }, offload: { state: 'available' }, 'visual-editor': { state: 'available' }, compose: { state: 'available' }, import: { state: 'available' },
  };
}

async function snapshot(box = 'default', deps = {}) {
  const assets = deps.assets || require('./assets');
  const [state, items] = await Promise.all([tools(deps), settle(() => assets.list(box, {}, deps))]);
  const list = Array.isArray(items) ? items : [];
  return {
    box, at: new Date((deps.now || Date.now)()).toISOString(), assetsError: Array.isArray(items) ? null : items.error,
    categories: categories.ids().map((id) => {
      const c = categories.get(id), mine = list.filter((x) => x.category === id);
      return { id, label: c.label, detail: c.detail, preview: c.preview, tools: c.tools.map((t) => ({ id: t, ...(state[t] || { state: 'unknown' }) })), combine: c.combine,
        assets: mine.length, bytes: mine.reduce((n, x) => n + x.bytes, 0), latest: mine.slice(-3).reverse().map((x) => ({ id: x.id, name: x.name, tool: x.source.tool, createdAt: x.createdAt })) };
    }),
    cross: categories.CROSS,
  };
}

module.exports = { tools, snapshot };
