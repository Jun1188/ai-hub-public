// ComfyUI 실행 결과(history의 outputs)를 자산함으로 모은다. 워크플로 실행 자체는 기존 local-runtime.comfyWorkflow가 하고,
// 여기서는 출력 파일을 /view로 받아 분류(이미지·텍스처·동영상·효과음·모델링)를 붙여 넣기만 한다.
'use strict';

const KEY_HINT = { images: 'image', gifs: 'video', videos: 'video', video: 'video', audio: 'sound', '3d': 'model', meshes: 'model', mesh: 'model' };
const LIMIT = { files: 64, bytes: 256 * 1024 * 1024 };

function comfyOrigin(deps = {}) {
  const value = deps.comfyUrl || require('../config').load().localRuntimes?.comfyUrl || 'http://127.0.0.1:8188';
  const u = new URL(value);
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) || u.username || u.password) throw new Error('이 PC의 ComfyUI 주소가 필요합니다.');
  return u.origin;
}

/** outputs {노드ID: {images:[{filename,subfolder,type}], ...}}에서 받을 파일 목록. temp(미리보기)는 기본으로 뺀다. */
function files(outputs, { includeTemp = false } = {}) {
  const out = [];
  for (const [node, value] of Object.entries(outputs || {})) {
    for (const [key, list] of Object.entries(value || {})) {
      if (!Array.isArray(list)) continue;
      for (const f of list) {
        if (!f || typeof f.filename !== 'string' || !f.filename || /[\\/]|\.\./.test(f.filename)) continue;
        if (typeof f.subfolder === 'string' && /\.\.|^[\\/]|:/.test(f.subfolder)) continue;
        if (f.type === 'temp' && !includeTemp) continue;
        out.push({ node, key, filename: f.filename, subfolder: f.subfolder || '', type: f.type || 'output', hint: KEY_HINT[key] });
      }
    }
  }
  return out.slice(0, LIMIT.files);
}

/** 결과 파일을 받아 자산함에 넣는다. category를 주면(예: texture) 그 분류를 우선한다. */
async function collect(box, { promptId, outputs, workflow, inputs, category, includeTemp } = {}, deps = {}) {
  const origin = comfyOrigin(deps), assets = deps.assets || require('./assets');
  const saved = [], skipped = [];
  let total = 0;
  for (const f of files(outputs, { includeTemp })) {
    const url = `${origin}/view?${new URLSearchParams({ filename: f.filename, subfolder: f.subfolder, type: f.type })}`;
    try {
      const res = await (deps.fetch || fetch)(url, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if ((total += buf.length) > LIMIT.bytes) throw new Error('한 번에 받을 결과가 256 MiB를 넘습니다.');
      saved.push(await assets.add(box, { name: f.filename, data: buf, category: category || f.hint,
        source: { tool: 'comfyui', ref: promptId ? String(promptId) : undefined, params: { node: f.node, workflow: workflow ? String(workflow).slice(0, 300) : undefined, inputs } } }, deps));
    } catch (e) { skipped.push({ file: f.filename, reason: String(e.message || e).slice(0, 160) }); }
  }
  return { saved, skipped };
}

module.exports = { files, collect, comfyOrigin };
