'use strict';
// 리소스 허브 탭: Herdr처럼 분류별 도구 상태와 결과물을 한 화면에서 보고, 분류마다 원본 도구(voicebox·ComfyUI 등)를 조작해
// 결과를 자산함에 모으고, 고른 자산을 합친다(스프라이트 시트·오디오 믹스·이미지+음성 영상·엔진 묶음).
window.resourceHub = (() => {
  const R = () => window.resourceHubRender;
  const STATE_LABEL = { running: '실행 중', stopped: '꺼짐', 'not-installed': '미설치', configured: 'MCP 등록됨', none: '미연결', available: '사용 가능', unknown: '확인 불가' };
  const TOOL_LABEL = { voicebox: 'voicebox', comfyui: 'ComfyUI', 'image-mcp': '이미지 MCP', 'blender-mcp': 'Blender MCP', 'herdr-agent': 'Herdr 에이전트', offload: '위임', 'visual-editor': '시각 노드 에디터', compose: '합치기', import: '가져오기' };
  const COMBINE_LABEL = { 'sprite-sheet': '스프라이트 시트', 'audio-mix': '오디오 믹스', 'image-voice-video': '이미지+음성 영상' };
  const COMFY = new Set(['image', 'texture', 'sound', 'video', 'model']);
  let box = 'default', overview = null, category = null, assets = [], busy = false;
  const selected = [];   // 고른 순서가 합치기 순서다
  const previews = new Map();
  const out = (text) => { $('rh-output').textContent = text; };
  const action = (fn) => async (...a) => {
    if (busy) { toast('리소스 허브 작업이 진행 중입니다.', true); return; }
    busy = true;
    try { await fn(...a); } catch (e) { toast(e.message, true); out(e.message); } finally { busy = false; }
  };
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn); else if (k === 'text') n.textContent = v; else n.setAttribute(k, v); } n.append(...kids.filter(Boolean)); return n; };
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); };
  const labelOf = (id) => overview?.categories.find((c) => c.id === id)?.label || id;
  const bytes = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

  async function refresh() {
    const boxes = await call(window.hub.rhBoxes);
    if (!boxes.includes(box)) boxes.unshift(box);
    $('rh-box').innerHTML = boxes.map((b) => `<option value="${esc(b)}" ${b === box ? 'selected' : ''}>${esc(b)}</option>`).join('');
    overview = await call(window.hub.rhOverview, box);
    const grid = $('rh-overview'); grid.innerHTML = '';
    for (const c of overview.categories) {
      const card = el('button', { class: 'rh-card' + (c.id === category ? ' active' : ''), type: 'button', 'aria-pressed': String(c.id === category), on: { click: action(() => openCategory(c.id)) } },
        el('strong', { text: c.label }), el('span', { class: 'hint', text: c.detail }),
        el('span', { class: 'rh-tools' }, ...c.tools.map((t) => el('span', { class: 'rh-chip rh-' + t.state, text: `${TOOL_LABEL[t.id] || t.id} · ${STATE_LABEL[t.state] || t.state}` }))),
        el('span', { class: 'rh-count', text: c.assets ? `자산 ${c.assets}개 · ${bytes(c.bytes)}` : '자산 없음' }),
        c.latest.length ? el('span', { class: 'hint', text: '최근: ' + c.latest.map((x) => x.name).join(', ') }) : null);
      grid.append(card);
    }
    if (category) await openCategory(category, true);
  }

  async function openCategory(id, keep) {
    category = id;
    const c = overview.categories.find((x) => x.id === id);
    $('rh-workspace').hidden = false;
    $('rh-ws-title').textContent = c.label;
    $('rh-ws-detail').textContent = c.detail + ' · 도구: ' + c.tools.map((t) => `${TOOL_LABEL[t.id] || t.id}(${STATE_LABEL[t.state] || t.state})`).join(', ');
    document.querySelectorAll('#rh-overview .rh-card').forEach((b) => { const on = b.firstChild.textContent === c.label; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    if (!keep) { $('rh-preview').innerHTML = ''; requestAnimationFrame(() => $('rh-workspace').scrollIntoView({ block: 'start', behavior: 'smooth' })); }
    await toolPanel(c);
    await loadAssets();
    combinePanel(c);
  }

  async function loadAssets() {
    assets = await call(window.hub.rhAssets, box, { category });
    const list = $('rh-assets'); list.innerHTML = '';
    if (!assets.length) { list.textContent = '이 분류의 자산이 아직 없습니다. 도구로 만들거나 가져오세요.'; return; }
    for (const a of assets.slice().reverse()) {
      const check = el('input', { type: 'checkbox', 'aria-label': a.name + ' 선택' });
      check.checked = selected.includes(a.id);
      check.addEventListener('change', () => { const i = selected.indexOf(a.id); if (check.checked && i < 0) selected.push(a.id); if (!check.checked && i >= 0) selected.splice(i, 1); selectionLine(); });
      list.append(el('div', { class: 'rh-asset' }, check,
        el('button', { type: 'button', class: 'link', text: a.name, on: { click: action(() => preview(a)) } }),
        el('span', { class: 'hint', text: `${a.source.tool}${a.parents.length ? ' · 재료 ' + a.parents.length : ''} · ${bytes(a.bytes)} · ${when(a.createdAt)}` })));
    }
    selectionLine();
  }
  function selectionLine() { $('rh-selection').textContent = selected.length ? `선택 ${selected.length}개 (고른 순서대로 합칩니다)` : '합칠 자산을 고르세요. 분류를 옮겨도 선택은 유지됩니다.'; }

  async function previewUrl(id) {
    if (!previews.has(id)) { const p = await call(window.hub.rhPreview, box, id); if (p.tooLarge) throw Error(p.item.name + '은 24 MB가 넘어 미리보기·합치기에 쓰지 않습니다.'); previews.set(id, p); }
    return previews.get(id);
  }
  async function preview(a) {
    const host = $('rh-preview'); host.innerHTML = '';
    const kind = overview.categories.find((c) => c.id === a.category).preview;
    if (!['image', 'audio', 'video', 'text'].includes(kind)) { host.append(el('p', { class: 'hint', text: `${a.name} · ${a.mime} · ${bytes(a.bytes)} · sha256 ${a.sha256.slice(0, 16)}… (미리보기 없음, 엔진 묶음으로 내보낼 수 있습니다)` })); return; }
    const { url } = await previewUrl(a.id);
    if (kind === 'image') host.append(el('img', { src: url, alt: a.name, class: 'rh-media' }));
    if (kind === 'audio') host.append(el('audio', { src: url, controls: '', class: 'rh-media' }));
    if (kind === 'video') host.append(el('video', { src: url, controls: '', class: 'rh-media' }));
    if (kind === 'text') host.append(el('pre', { class: 'output', text: new TextDecoder().decode(Uint8Array.from(atob(url.split(',')[1]), (ch) => ch.charCodeAt(0))).slice(0, 20000) }));
    host.append(el('p', { class: 'hint', text: `출처: ${a.source.tool}${a.source.ref ? ' ' + a.source.ref : ''}${a.source.params ? ' · ' + JSON.stringify(a.source.params).slice(0, 300) : ''}` }));
  }

  // 분류별 도구 패널
  async function toolPanel(c) {
    const host = $('rh-tool'); host.innerHTML = '';
    if (c.id === 'voice') return voicePanel(host);
    if (COMFY.has(c.id)) comfyPanel(host, c);
    if (c.id === 'model' || c.id === 'animation') host.append(el('p', { class: 'hint', text: 'Blender MCP를 MCP 연결 설정에 등록하면 모델·애니메이션 생성 도구로 쓸 수 있습니다. 다른 도구로 만든 파일은 가져오기로 모읍니다.' }), el('button', { type: 'button', text: 'MCP 연결 설정', on: { click: () => hubGo('mcp') } }));
    if (c.id === 'level') host.append(el('p', { class: 'hint', text: '맵·노드 그래프는 시각 노드 에디터에서 만들고 Tiled(.tmj)·JSON으로 내보낸 뒤 가져오세요.' }), el('button', { type: 'button', text: '시각 노드 에디터 열기', on: { click: () => document.querySelector('[data-creation-pane="web"]').click() } }));
    if (['text', 'shader', 'vector', 'image'].includes(c.id)) host.append(el('p', { class: 'hint', text: '위임(offload)이나 Herdr 에이전트로 만든 파일은 가져오기로 모읍니다.' }), el('button', { type: 'button', text: 'Herdr 열기', on: { click: () => hubGo('orchestration') } }));
    if (c.id === 'font') host.append(el('p', { class: 'hint', text: '폰트는 라이선스를 확인한 파일만 가져오세요.' }));
  }

  async function voicePanel(host) {
    const st = await call(window.hub.rhVoiceStatus);
    host.append(el('p', { class: 'hint', text: st.reachable ? `voicebox 실행 중 · 백엔드 ${st.backend}${st.gpu ? ' (GPU)' : ' (CPU — GPU를 쓰려면 voicebox 앱에서 CUDA 백엔드를 받으세요)'}` : 'voicebox가 꺼져 있습니다. 창을 열면 로컬 API가 켜집니다.' }),
      el('button', { type: 'button', text: 'voicebox 창 열기', on: { click: action(async () => { await call(window.hub.rhVoiceOpen); out('voicebox를 여는 중입니다. 몇 초 뒤 새로고침하세요.'); }) } }));
    if (!st.reachable) return;
    const profiles = await call(window.hub.rhVoiceProfiles);
    const select = el('select', { id: 'rh-voice-profile', 'aria-label': '목소리' }); select.innerHTML = profiles.length ? profiles.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.language || '')})</option>`).join('') : '<option value="">목소리 없음 — 먼저 복제하세요</option>';
    const name = el('input', { placeholder: '새 목소리 이름', 'aria-label': '새 목소리 이름' }), lang = el('select', { 'aria-label': '언어' }), ref = el('input', { placeholder: '참조 음성 대본 (비우면 자동 받아쓰기)', 'aria-label': '참조 음성 대본' });
    lang.innerHTML = ['ko', 'en', 'ja', 'zh'].map((l) => `<option>${l}</option>`).join('');
    const lines = el('textarea', { rows: '4', placeholder: '한 줄에 대사 하나. 줄마다 음성 파일 하나가 자산함에 들어갑니다.', 'aria-label': '대사' });
    const size = el('select', { 'aria-label': '모델 크기' }); size.innerHTML = '<option value="0.6B">0.6B (권장 · 8GB VRAM)</option><option value="1.7B">1.7B (VRAM 약 6GB · 다른 GPU 작업과 동시 금지)</option>';
    host.append(el('h3', { text: '목소리 복제' }), el('p', { class: 'hint', text: '참조 음성으로 목소리를 만듭니다(zero-shot 복제, 모델 재학습 아님). 본인 또는 동의받은 화자의 음성만 쓰세요.' }),
      el('div', { class: 'row' }, name, lang, ref, el('button', { type: 'button', text: '참조 음성 선택해 복제', on: { click: action(async () => {
        const r = await call(window.hub.rhVoiceClone, { name: name.value, language: lang.value, referenceText: ref.value });
        if (!r.cancelled) { out(`목소리 "${r.name}"를 만들었습니다. 대본: ${r.referenceText}`); await openCategory('voice', true); }
      }) } })),
      el('h3', { text: '대사 생성' }), el('div', { class: 'row' }, select, size), lines,
      el('button', { type: 'button', class: 'primary', text: '생성해 자산함에 모으기', on: { click: action(() => generateLines(select.value, lines.value, lang.value, size.value)) } }));
  }

  async function generateLines(profileId, text, language, modelSize) {
    const rows = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!profileId) throw Error('목소리를 먼저 고르거나 복제하세요.');
    if (!rows.length) throw Error('대사를 한 줄 이상 입력하세요.');
    if (rows.length > 50) throw Error('한 번에 50줄까지 생성합니다.');
    for (let i = 0; i < rows.length; i++) {
      out(`${i + 1}/${rows.length} 생성 요청 · 처음에는 모델을 내려받느라 오래 걸릴 수 있습니다.`);
      const g = await call(window.hub.rhVoiceGenerate, { profileId, text: rows[i], language, modelSize });
      const started = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 2000));
        const p = await call(window.hub.rhVoicePoll, g.id);
        if (p.failed) throw Error(`${i + 1}번 대사 생성 실패: ${p.error || p.status}`);
        if (p.done) break;
        if (Date.now() - started > 20 * 60 * 1000) throw Error(`${i + 1}번 대사가 20분 안에 끝나지 않았습니다. voicebox 창에서 확인하세요.`);
        out(`${i + 1}/${rows.length} 생성 중 (${Math.round((Date.now() - started) / 1000)}초)`);
      }
      await call(window.hub.rhVoiceCollect, box, { id: g.id, name: `line-${String(i + 1).padStart(2, '0')}`, params: { ...g.params, text: rows[i] } });
    }
    out(`${rows.length}개 대사를 자산함에 모았습니다.`);
    await refresh();
  }

  function comfyPanel(host, c) {
    const comfy = c.tools.find((t) => t.id === 'comfyui') || {};
    const wf = el('input', { placeholder: 'ComfyUI API 워크플로 JSON 경로', 'aria-label': '워크플로 경로' }), inputs = el('textarea', { rows: '3', 'aria-label': '노드 입력 JSON' }); inputs.value = '{}';
    // iframe은 주소를 정한 뒤에 만든다(빈 about:blank에 allow-scripts+allow-same-origin을 주면 Chromium이 탈출 경고를 낸다).
    let frame = null;
    const frameHost = el('div');
    host.append(el('p', { class: 'hint', text: `ComfyUI ${STATE_LABEL[comfy.state] || comfy.state || ''}${comfy.version ? ' ' + comfy.version : ''} · 결과는 "${c.label}" 분류로 모읍니다.` }),
      el('div', { class: 'row' },
        comfy.state === 'stopped' ? el('button', { type: 'button', text: 'ComfyUI 서버 시작', on: { click: action(async () => { out('ComfyUI 서버를 시작하는 중…'); await call(window.hub.localStartComfy); await refresh(); }) } }) : null,
        comfy.state === 'not-installed' ? el('button', { type: 'button', text: '로컬 런타임 열기', on: { click: () => hubGo('delegate', 'local-runtime-status') } }) : null,
        el('button', { type: 'button', text: 'ComfyUI 화면 열기·닫기', on: { click: action(async () => {
          if (frame) { frame.remove(); frame = null; return; }
          const src = await call(window.hub.studioComfyUrl);
          frame = el('iframe', { class: 'cs-frame', title: '이 PC의 ComfyUI', src, sandbox: 'allow-scripts allow-same-origin allow-forms allow-downloads' });
          frameHost.append(frame);
        }) } })),
      el('div', { class: 'row' }, wf, el('button', { type: 'button', text: '워크플로 고르기', on: { click: action(async () => { const f = await call(window.hub.localPickWorkflow); if (f) wf.value = f; }) } })),
      inputs,
      el('button', { type: 'button', class: 'primary', text: '실행해 자산함에 모으기', on: { click: action(async () => {
        const values = JSON.parse(inputs.value || '{}');
        out('ComfyUI 실행 중…');
        const r = await call(window.hub.mediaRun, { kind: 'image', workflowFile: wf.value.trim(), inputs: values });
        if (r.status === 'cancelled') { out('취소했습니다.'); return; }
        const got = await call(window.hub.rhComfyCollect, box, { promptId: r.id, outputs: r.outputs, workflow: wf.value.trim(), inputs: values, category: c.id });
        out(`결과 ${got.saved.length}개를 모았습니다${got.skipped.length ? ` · 건너뜀 ${got.skipped.length}개: ` + got.skipped.map((s) => s.file + ' ' + s.reason).join(', ') : ''}.`);
        await refresh();
      }) } }), frameHost);
  }

  // 합치기 패널: 분류가 지원하는 합치기 + 모든 분류에 쓰는 엔진 묶음
  function combinePanel(c) {
    const host = $('rh-combine'); host.innerHTML = '';
    const nameInput = (v) => el('input', { value: v, 'aria-label': '결과 이름' });
    for (const kind of c.combine) {
      if (kind === 'sprite-sheet') {
        const cols = el('input', { type: 'number', min: '0', value: '0', 'aria-label': '열 수(0=자동)' }), pad = el('input', { type: 'number', min: '0', max: '64', value: '2', 'aria-label': '간격(px)' }), name = nameInput('sheet');
        host.append(el('div', { class: 'row' }, el('strong', { text: COMBINE_LABEL[kind] }), el('label', { text: '열(0=자동)' }), cols, el('label', { text: '간격' }), pad, name, el('button', { type: 'button', text: '선택한 이미지로 시트 만들기', on: { click: action(() => buildSheet(+cols.value, +pad.value, name.value)) } })));
      }
      if (kind === 'audio-mix') {
        const gap = el('input', { type: 'number', min: '0', step: '0.1', value: '0.3', 'aria-label': '클립 사이 간격(초)' }), name = nameInput('mix');
        host.append(el('div', { class: 'row' }, el('strong', { text: COMBINE_LABEL[kind] }), el('label', { text: '간격(초)' }), gap, name, el('button', { type: 'button', text: '선택한 음성·효과음 믹스', on: { click: action(() => buildMix(+gap.value, name.value)) } })));
      }
      if (kind === 'image-voice-video') {
        const res = el('select', { 'aria-label': '해상도' }), motion = el('select', { 'aria-label': '움직임' }), name = nameInput('animatic');
        res.innerHTML = ['1280x720', '1920x1080', '1080x1920', '1024x1024'].map((r) => `<option>${r}</option>`).join('');
        motion.innerHTML = '<option value="zoom-in">천천히 확대</option><option value="none">고정</option><option value="pan-left">왼쪽으로</option><option value="pan-right">오른쪽으로</option>';
        host.append(el('div', { class: 'row' }, el('strong', { text: COMBINE_LABEL[kind] }), res, motion, name, el('button', { type: 'button', text: '선택한 이미지·음성으로 영상', on: { click: action(() => buildVideo(res.value, motion.value, name.value)) } })),
          el('p', { class: 'hint', text: '고른 순서대로 이미지와 음성을 짝지어 장면을 만듭니다. 영상 길이만큼 실시간으로 녹화합니다.' }));
      }
    }
    const engine = el('select', { 'aria-label': '엔진' }); engine.innerHTML = '<option value="unity">Unity</option><option value="unreal">Unreal</option><option value="godot">Godot</option>';
    host.append(el('div', { class: 'row' }, el('strong', { text: '엔진 임포트 묶음' }), engine, el('button', { type: 'button', text: '선택한 자산 내보내기', on: { click: action(async () => {
      if (!selected.length) throw Error('내보낼 자산을 고르세요.');
      const r = await call(window.hub.rhBundle, box, selected, engine.value);
      if (!r.cancelled) out(`${r.files}개 파일을 ${r.target}에 내보냈습니다 (출처 표 ${r.manifest}).`);
    }) } })));
  }

  async function itemsOf(categoriesWanted) {
    const all = await call(window.hub.rhAssets, box, {});
    return selected.map((id) => all.find((a) => a.id === id)).filter((a) => a && categoriesWanted.includes(a.category));
  }
  async function save(kind, blob, name, category, parents, plan) {
    const item = await call(window.hub.rhSaveComposed, box, { kind, name, category, parents, plan, base64: await R().blobToBase64(blob) });
    out(`${item.name}(${bytes(item.bytes)})을 "${labelOf(category)}" 분류에 저장했습니다. 재료 ${parents.length}개.`);
    return item;
  }

  async function buildSheet(columns, padding, name) {
    const items = await itemsOf(['image', 'vector']);
    if (!items.length) throw Error('이미지를 고르세요.');
    const urls = {}, frames = [];
    for (const a of items) { urls[a.id] = (await previewUrl(a.id)).url; const img = await R().loadImage(urls[a.id]); frames.push({ asset: a.id, width: img.naturalWidth, height: img.naturalHeight }); }
    const safe = (name || 'sheet').replace(/[^\w-]/g, '_');
    const plan = await call(window.hub.rhPlan, 'sprite-sheet', frames, { columns, padding, name: safe });
    const png = await save('sprite-sheet', await R().spriteSheet(plan, urls), safe + '.png', 'image', items.map((a) => a.id), { columns: plan.columns, padding: plan.padding, cell: plan.cell });
    await save('sprite-sheet', new Blob([JSON.stringify(plan.atlas, null, 2)], { type: 'application/json' }), safe + '.json', 'animation', [png.id], { atlasFor: png.id });
    await refresh();
  }

  async function buildMix(gap, name) {
    const items = await itemsOf(['voice', 'sound']);
    if (!items.length) throw Error('음성이나 효과음을 고르세요.');
    const buffers = {}, tracks = { voice: { name: '음성', clips: [] }, sound: { name: '효과음·음악', clips: [] } }, ends = { voice: 0, sound: 0 };
    for (const a of items) {
      buffers[a.id] = await R().decode((await previewUrl(a.id)).url);
      tracks[a.category].clips.push({ asset: a.id, start: ends[a.category], duration: buffers[a.id].duration, fadeOut: 0.02 });
      ends[a.category] += buffers[a.id].duration + Math.max(0, gap);
    }
    const plan = await call(window.hub.rhPlan, 'audio-mix', Object.values(tracks).filter((t) => t.clips.length), { sampleRate: 48000 });
    await save('audio-mix', await R().audioMix(plan, buffers), (name || 'mix').replace(/[^\w-]/g, '_') + '.wav', 'sound', plan.parents, { tracks: plan.tracks, duration: plan.duration });
    await refresh();
  }

  async function buildVideo(resolution, motion, name) {
    const images = await itemsOf(['image']), voices = await itemsOf(['voice']);
    if (!images.length) throw Error('장면 이미지를 고르세요.');
    const urls = {}, buffers = {};
    for (const a of images) urls[a.id] = (await previewUrl(a.id)).url;
    for (const a of voices) buffers[a.id] = await R().decode((await previewUrl(a.id)).url);
    const scenes = images.map((a, i) => ({ image: a.id, voice: voices[i]?.id, voiceDuration: voices[i] ? buffers[voices[i].id].duration : undefined, duration: voices[i] ? 0 : 3, motion }));
    const [width, height] = resolution.split('x').map(Number);
    const plan = await call(window.hub.rhPlan, 'image-voice-video', scenes, { width, height, fps: 30 });
    out(`영상 녹화 중 · ${plan.duration.toFixed(1)}초`);
    const blob = await R().imageVoiceVideo(plan, urls, buffers, (p) => { $('rh-output').textContent = `영상 녹화 중 ${Math.round(p * 100)}%`; });
    await save('image-voice-video', blob, (name || 'animatic').replace(/[^\w-]/g, '_') + '.webm', 'video', plan.parents, { width, height, fps: plan.fps, scenes: plan.scenes });
    await refresh();
  }

  $('rh-refresh').addEventListener('click', action(refresh));
  $('rh-box').addEventListener('change', action(async () => { box = $('rh-box').value; selected.length = 0; previews.clear(); await refresh(); }));
  $('rh-box-add').addEventListener('click', action(async () => {
    const name = $('rh-box-new').value.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name)) throw Error('자산함 이름은 영문 소문자·숫자·-_ 64자 이내입니다.');
    box = name; selected.length = 0; previews.clear(); $('rh-box-new').value = ''; await refresh();
  }));
  $('rh-import').addEventListener('click', action(async () => { if (!category) throw Error('분류를 먼저 고르세요.'); const r = await call(window.hub.rhImport, box, category); if (!r.cancelled) { out(`${r.name}을 가져왔습니다.`); await refresh(); } }));
  $('rh-remove').addEventListener('click', action(async () => {
    const mine = selected.filter((id) => assets.some((a) => a.id === id));
    if (!mine.length) throw Error('이 분류에서 휴지통으로 옮길 자산을 고르세요.');
    for (const id of mine) { const r = await call(window.hub.rhRemove, box, id); if (r.cancelled) break; selected.splice(selected.indexOf(id), 1); previews.delete(id); }
    await refresh();
  }));
  $('rh-select-all').addEventListener('click', () => { for (const a of assets) if (!selected.includes(a.id)) selected.push(a.id); loadAssets(); });
  document.querySelector('[data-creation-pane="hub"]').addEventListener('click', action(refresh));
  return { refresh, openCategory };
})();
