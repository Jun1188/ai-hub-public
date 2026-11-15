'use strict';
// 리소스 허브 코어: 분류, 자산함, voicebox·ComfyUI 수집, 합치기 계획, 엔진 묶음, 종합 현황. 네트워크·GPU 없이 임시 폴더와 대역으로 시험한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const categories = require('../src/core/resource-hub/categories');
const assets = require('../src/core/resource-hub/assets');
const voicebox = require('../src/core/resource-hub/voicebox');
const comfy = require('../src/core/resource-hub/comfy-outputs');
const compose = require('../src/core/resource-hub/compose');
const overview = require('../src/core/resource-hub/overview');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'resource-hub-'));
const deps = { root: path.join(scratch, 'assets'), now: () => Date.parse('2026-11-15T00:00:00Z') };
const json = (v, headers = {}) => ({ ok: true, status: 200, json: async () => v, headers: { get: (k) => headers[k.toLowerCase()] || null } });
const bin = (buf, type) => ({ ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), headers: { get: (k) => (k.toLowerCase() === 'content-type' ? type : null) } });

(async () => {
  let checks = 0;
  try {
    // 분류: 12종, 겹치는 확장자는 고른 분류를 따르고 없으면 첫 분류
    assert.equal(categories.ids().length, 12); checks++;
    assert.equal(categories.classify('a.png').category, 'image'); assert.equal(categories.classify('a.png', 'texture').category, 'texture');
    assert.equal(categories.classify('m.json').category, 'animation'); assert.equal(categories.classify('m.json', 'level').category, 'level');
    assert.equal(categories.classify('clip.webm', 'video').mime, 'video/webm'); assert.equal(categories.classify('noext'), null); assert.equal(categories.classify('a.exe'), null); checks += 7;

    // 자산함: 넣기·목록·부모 검사·경로·옮기기
    const img = await assets.add('demo', { name: 'hero.png', data: Buffer.from('png-bytes'), source: { tool: 'comfyui', ref: 'p1', params: { seed: 7 } } }, deps);
    assert.equal(img.category, 'image'); assert.match(img.file, /^files\/a-[0-9a-f]{12}\.png$/); assert.equal(img.bytes, 9); checks += 3;
    await assert.rejects(assets.add('demo', { name: 'x.png', data: Buffer.from('1'), parents: ['a-missing'] }, deps), /부모 자산/); checks++;
    await assert.rejects(assets.add('../evil', { name: 'x.png', data: Buffer.from('1') }, deps), /자산함 이름/); checks++;
    await assert.rejects(assets.add('demo', { name: 'x.exe', data: Buffer.from('1') }, deps), /지원하지 않는/); checks++;
    await assert.rejects(assets.add('demo', { name: 'x.png', from: 'relative.png' }, deps), /절대 경로/); checks++;
    const tex = await assets.add('demo', { name: 'stone.png', data: Buffer.from('tex'), category: 'texture', parents: [img.id] }, deps);
    assert.equal(tex.category, 'texture'); assert.deepEqual(tex.parents, [img.id]); checks += 2;
    const parallel = await Promise.all([1, 2, 3, 4, 5].map((n) => assets.add('demo', { name: `f${n}.wav`, data: Buffer.from('w' + n) }, deps)));
    assert.equal((await assets.list('demo', {}, deps)).length, 7); assert.equal((await assets.list('demo', { category: 'voice' }, deps)).length, 5); checks += 2;
    const where = await assets.pathOf('demo', img.id, deps);
    assert.equal(fs.readFileSync(where.path, 'utf8'), 'png-bytes'); checks++;
    await assert.rejects(assets.remove('demo', img.id, deps), /만든 결과물이 있어/); checks++;
    await assets.remove('demo', parallel[0].id, deps);
    assert.equal((await assets.list('demo', {}, deps)).length, 6); assert.ok(fs.existsSync(path.join(deps.root, 'demo', '.trash', path.basename(parallel[0].file)))); checks += 2;
    assert.deepEqual(await assets.boxes(deps), ['demo']); checks++;

    // voicebox: 꺼져 있으면 reachable:false, 복제는 대본이 없으면 받아쓴 뒤 프로필+샘플, 생성 기본 0.6B, 결과 수집
    assert.equal((await voicebox.status({ fetch: async () => { throw new Error('ECONNREFUSED'); } })).reachable, false); checks++;
    assert.throws(() => voicebox.base({ baseUrl: 'http://example.com:17493' }), /loopback/); checks++;
    const sample = path.join(scratch, 'ref.wav'); fs.writeFileSync(sample, 'RIFFfake');
    const calls = [];
    const vfetch = async (url, opt = {}) => {
      const route = new URL(url).pathname; calls.push([opt.method, route, opt.body]);
      if (route === '/health') return json({ status: 'healthy', backend_variant: 'cpu', gpu_available: false });
      if (route === '/models/status') return json({ models: [{ model_name: 'qwen-tts-0.6B', display_name: 'Qwen TTS 0.6B', downloaded: false, loaded: false }] });
      if (route === '/transcribe') return json({ text: '안녕하세요 반갑습니다' });
      if (route === '/profiles' && opt.method === 'POST') return json({ id: 'pf1', name: JSON.parse(opt.body).name });
      if (route === '/profiles/pf1/samples') return json({ id: 's1' });
      if (route === '/generate') return json({ id: 'g1', status: 'generating', model_size: JSON.parse(opt.body).model_size });
      if (route === '/history/g1') return json({ id: 'g1', status: 'completed', audio_path: 'x.wav', duration: 1.5 });
      if (route === '/audio/g1') return bin(Buffer.from('RIFFvoice'), 'audio/wav');
      return { ok: false, status: 404, json: async () => ({ detail: 'no' }) };
    };
    const vdeps = { ...deps, fetch: vfetch };
    const st = await voicebox.status(vdeps);
    assert.equal(st.reachable, true); assert.equal(st.backend, 'cpu'); assert.equal(st.models[0].name, 'qwen-tts-0.6B'); checks += 3;
    const cloned = await voicebox.clone({ name: '내레이터', samplePath: sample }, vdeps);
    assert.deepEqual(cloned, { id: 'pf1', name: '내레이터', referenceText: '안녕하세요 반갑습니다' });
    assert.deepEqual(calls.filter((c) => c[0] === 'POST').map((c) => c[1]), ['/transcribe', '/profiles', '/profiles/pf1/samples']); checks += 2;
    await assert.rejects(voicebox.clone({ name: 'x', samplePath: 'rel.wav' }, vdeps), /절대 경로/); checks++;
    const gen = await voicebox.generate({ profileId: 'pf1', text: '첫 번째 대사' }, vdeps);
    assert.equal(gen.id, 'g1'); assert.equal(JSON.parse(calls.find((c) => c[1] === '/generate')[2]).model_size, '0.6B'); checks += 2;
    await assert.rejects(voicebox.generate({ profileId: 'pf1', text: ' ' }, vdeps), /대사를 입력/); checks++;
    const polled = await voicebox.poll('g1', vdeps);
    assert.equal(polled.done, true); assert.equal(polled.duration, 1.5); checks += 2;
    const voiceAsset = await voicebox.collect('demo', { id: 'g1', name: 'line1', params: gen.params }, vdeps);
    assert.equal(voiceAsset.category, 'voice'); assert.equal(voiceAsset.name, 'line1.wav'); assert.equal(voiceAsset.source.tool, 'voicebox'); assert.equal(voiceAsset.source.ref, 'g1'); checks += 4;

    // ComfyUI: outputs에서 temp·위험 경로를 빼고 /view로 받아 분류 힌트대로 넣는다
    const outputs = { 9: { images: [{ filename: 'ComfyUI_0001.png', subfolder: '', type: 'output' }, { filename: 'prev.png', subfolder: '', type: 'temp' }, { filename: '../x.png', type: 'output' }] },
      12: { gifs: [{ filename: 'walk.webm', subfolder: 'anim', type: 'output' }] }, 15: { audio: [{ filename: 'hit.wav', subfolder: '', type: 'output' }] } };
    assert.deepEqual(comfy.files(outputs).map((f) => [f.filename, f.hint]), [['ComfyUI_0001.png', 'image'], ['walk.webm', 'video'], ['hit.wav', 'sound']]); checks++;
    const seen = [];
    const got = await comfy.collect('demo', { promptId: 'p9', outputs, workflow: 'C:/wf.json' }, { ...deps, comfyUrl: 'http://127.0.0.1:8188', fetch: async (url) => { seen.push(url); return bin(Buffer.from('data'), 'application/octet-stream'); } });
    assert.deepEqual(got.saved.map((x) => x.category), ['image', 'video', 'sound']); assert.equal(got.skipped.length, 0);
    assert.ok(seen.every((u) => u.startsWith('http://127.0.0.1:8188/view?'))); assert.match(seen[1], /subfolder=anim/); checks += 4;
    assert.throws(() => comfy.comfyOrigin({ comfyUrl: 'http://10.0.0.5:8188' }), /이 PC/); checks++;

    // 합치기 계획
    const sheet = compose.spriteSheet([{ asset: 'a', width: 64, height: 64 }, { asset: 'b', width: 64, height: 64 }, { asset: 'c', width: 32, height: 48 }], { padding: 2, name: 'walk' });
    assert.equal(sheet.columns, 2); assert.equal(sheet.rows, 2); assert.equal(sheet.width, 2 * 64 + 3 * 2); assert.equal(sheet.cells[2].drawX, sheet.cells[2].x + 16);
    assert.deepEqual(sheet.atlas.frames.walk_001.frame, { x: 68, y: 2, w: 64, h: 64 }); checks += 5;
    assert.throws(() => compose.spriteSheet(Array.from({ length: 200 }, () => ({ asset: 'a', width: 1024, height: 1024 }))), /8192px/); checks++;
    const mix = compose.audioMix([{ name: '대사', clips: [{ asset: 'v1', start: 0, duration: 2, fadeOut: 9 }] }, { name: '효과음', gain: 0.5, clips: [{ asset: 's1', start: 1.5, duration: 1 }] }]);
    assert.equal(mix.duration, 2.5); assert.equal(mix.tracks[0].clips[0].fadeOut, 1); assert.deepEqual(mix.parents, ['v1', 's1']); checks += 3;
    assert.throws(() => compose.audioMix([{ clips: [{ asset: 'x', start: 0 }] }]), /길이/); checks++;
    const video = compose.imageVoiceVideo([{ image: 'i1', voice: 'v1', voiceDuration: 2 }, { image: 'i2', duration: 3, motion: 'zoom-in' }]);
    assert.equal(video.scenes[0].duration, 2.4); assert.equal(video.scenes[1].start, 2.4); assert.equal(video.duration, 5.4); assert.deepEqual(video.parents, ['i1', 'v1', 'i2']); checks += 4;
    assert.throws(() => compose.imageVoiceVideo([{ image: 'i1' }], { width: 999, height: 1 }), /해상도/); checks++;

    // 엔진 묶음: 분류별 폴더, 같은 이름 회피, 출처 표, 비어 있지 않은 폴더 거절
    const target = path.join(scratch, 'export-unity');
    const bundle = await compose.engineBundle('demo', [img.id, tex.id, voiceAsset.id, got.saved[2].id], { engine: 'unity', target }, deps);
    assert.equal(bundle.files, 4);
    const manifest = JSON.parse(fs.readFileSync(path.join(target, 'Assets/Generated/resource-manifest.json'), 'utf8'));
    assert.deepEqual(manifest.files.map((f) => f.path), ['Assets/Generated/Sprites/hero.png', 'Assets/Generated/Textures/stone.png', 'Assets/Generated/Audio/Voice/line1.wav', 'Assets/Generated/Audio/SFX/hit.wav']);
    assert.ok(fs.existsSync(path.join(target, 'Assets/Generated/Sprites/hero.png'))); checks += 3;
    await assert.rejects(compose.engineBundle('demo', [img.id], { engine: 'unity', target }, deps), /비어 있지 않습니다/); checks++;
    await assert.rejects(compose.engineBundle('demo', [img.id], { engine: 'cry', target: path.join(scratch, 'x') }, deps), /엔진은/); checks++;

    // 화면 렌더러의 WAV 인코더(순수 함수): 헤더·길이·클리핑
    const win = {};
    require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../ui/resource-hub-render.js'), 'utf8'), { window: win });
    const wav = Buffer.from(win.resourceHubRender.encodeWav([Float32Array.from([0, 1, -2]), Float32Array.from([0.5, -0.5, 0])], 48000));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF'); assert.equal(wav.toString('ascii', 8, 12), 'WAVE'); assert.equal(wav.readUInt16LE(22), 2); assert.equal(wav.readUInt32LE(24), 48000);
    assert.equal(wav.readUInt32LE(40), 3 * 2 * 2); assert.equal(wav.length, 44 + 12); assert.equal(wav.readInt16LE(44 + 4), 32767); assert.equal(wav.readInt16LE(44 + 8), -32768); checks += 8;

    // 종합 현황: 도구 하나가 실패해도 나머지를 보여 준다
    const snap = await overview.snapshot('demo', { ...deps, voicebox: { status: async () => ({ reachable: true, backend: 'cpu', gpu: false, url: 'http://127.0.0.1:17493' }) },
      runtime: { status: async () => { throw new Error('runtime down'); } }, downstream: { listConfigured: () => [{ name: 'voicebox', connected: true }, { name: 'blender', connected: false }] } });
    const by = Object.fromEntries(snap.categories.map((c) => [c.id, c]));
    assert.equal(by.voice.tools[0].state, 'running'); assert.equal(by.image.tools[0].state, 'unknown'); assert.equal(by.model.tools[1].state, 'configured');
    assert.equal(by.voice.assets, 5); assert.equal(by.image.assets, 2); assert.equal(by.texture.assets, 1); assert.equal(snap.categories.length, 12); checks += 7;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log('Resource hub core: ' + checks + ' checks passed; no network, GPU or real tools used');
})().catch((e) => { console.error(e); process.exitCode = 1; });
