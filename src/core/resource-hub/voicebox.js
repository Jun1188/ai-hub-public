// voicebox(MIT, 로컬 음성 스튜디오) 어댑터. Aider처럼 Hub 탭이 원본 실행기를 직접 조작한다: 상태·모델·목소리 프로필·
// 참조 음성으로 목소리 복제(zero-shot, 모델 재학습 아님)·대사 생성·결과 수집. 원본 앱 화면은 voicebox 창 그대로 쓴다.
// 이 PC의 loopback 주소만 받는다. 8GB VRAM에서 안전하도록 생성 기본 모델 크기는 0.6B로 둔다(원본 기본은 1.7B).
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_URL = 'http://127.0.0.1:17493';
const SAFE_MODEL_SIZE = '0.6B';
const LIMITS = { sampleBytes: 50 * 1024 * 1024, text: 20000, audioBytes: 256 * 1024 * 1024 };

function base(deps = {}) {
  const u = new URL(deps.baseUrl || process.env.HUB_VOICEBOX_URL || DEFAULT_URL);
  if (u.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) || u.username || u.password) throw new Error('voicebox는 이 PC의 loopback 주소만 씁니다.');
  return u.origin;
}

async function request(method, route, { json, form, timeoutMs = 15000, raw = false } = {}, deps = {}) {
  const res = await (deps.fetch || fetch)(base(deps) + route, {
    method, signal: AbortSignal.timeout(timeoutMs),
    headers: json ? { 'content-type': 'application/json' } : undefined,
    body: json ? JSON.stringify(json) : form,
  });
  if (!res.ok) {
    let detail = '';
    try { detail = JSON.stringify((await res.json()).detail || '').slice(0, 300); } catch { /* 본문 없음 */ }
    throw new Error(`voicebox ${method} ${route} HTTP ${res.status} ${detail}`.trim());
  }
  return raw ? res : res.json();
}

/** 앱이 켜져 있는지, 백엔드(cpu/cuda), 모델 목록(받음·적재). 꺼져 있으면 reachable:false로 돌려준다(예외 아님). */
async function status(deps = {}) {
  try {
    const health = await request('GET', '/health', { timeoutMs: 3000 }, deps);
    const models = await request('GET', '/models/status', {}, deps).then((r) => r.models || [], () => []);
    return { reachable: true, url: base(deps), backend: health.backend_variant || health.backend_type || null, gpu: Boolean(health.gpu_available),
      models: models.map((m) => ({ name: m.model_name, label: m.display_name, downloaded: Boolean(m.downloaded), loaded: Boolean(m.loaded) })) };
  } catch (e) {
    return { reachable: false, url: base(deps), error: String(e.message || e).slice(0, 200) };
  }
}

async function profiles(deps = {}) {
  return (await request('GET', '/profiles', {}, deps)).map((p) => ({ id: p.id, name: p.name, language: p.language, type: p.voice_type, samples: p.sample_count ?? undefined }));
}

async function readSample(file) {
  if (!path.isAbsolute(file || '')) throw new Error('참조 음성 파일의 절대 경로가 필요합니다.');
  const st = await fs.promises.lstat(file);
  if (!st.isFile() || st.isSymbolicLink()) throw new Error('참조 음성은 일반 파일이어야 합니다.');
  if (st.size > LIMITS.sampleBytes) throw new Error('참조 음성이 50 MiB를 넘습니다.');
  return new Blob([await fs.promises.readFile(file)]);
}

/** 참조 음성 대본. 주어지지 않으면 voicebox의 로컬 Whisper로 받아쓴다. */
async function transcribe(file, { language } = {}, deps = {}) {
  const form = new FormData();
  form.append('file', await readSample(file), path.basename(file));
  if (language) form.append('language', language);
  const r = await request('POST', '/transcribe', { form, timeoutMs: 10 * 60 * 1000 }, deps);
  return String(r.text || '').trim();
}

/** 목소리 복제: 프로필을 만들고 참조 음성(대본 포함)을 붙인다. 모델을 다시 학습하지 않는다. */
async function clone({ name, language = 'ko', samplePath, referenceText } = {}, deps = {}) {
  const label = String(name || '').trim().slice(0, 80);
  if (!label) throw new Error('목소리 이름이 필요합니다.');
  const sample = await readSample(samplePath);
  const text = String(referenceText || '').trim() || await transcribe(samplePath, { language }, deps);
  if (!text) throw new Error('참조 음성의 대본을 얻지 못했습니다. 대본을 직접 입력하세요.');
  const profile = await request('POST', '/profiles', { json: { name: label, language, voice_type: 'cloned' } }, deps);
  const form = new FormData();
  form.append('file', sample, path.basename(samplePath));
  form.append('reference_text', text.slice(0, 2000));
  await request('POST', `/profiles/${encodeURIComponent(profile.id)}/samples`, { form, timeoutMs: 120000 }, deps);
  return { id: profile.id, name: profile.name, referenceText: text };
}

/** 대사 생성 요청. 결과는 poll()로 기다린다. */
async function generate({ profileId, text, language = 'ko', engine, modelSize = SAFE_MODEL_SIZE, seed, instruct } = {}, deps = {}) {
  if (!profileId) throw new Error('목소리 프로필을 고르세요.');
  const body = String(text || '').trim();
  if (!body) throw new Error('대사를 입력하세요.');
  if (body.length > LIMITS.text) throw new Error('대사가 2만 자를 넘습니다. 나눠서 생성하세요.');
  const json = { profile_id: profileId, text: body, language, model_size: modelSize };
  if (engine) json.engine = engine;
  if (Number.isInteger(seed)) json.seed = seed;
  if (instruct) json.instruct = String(instruct).slice(0, 500);
  const r = await request('POST', '/generate', { json, timeoutMs: 60000 }, deps);
  return { id: r.id, status: r.status || 'queued', params: { profileId, language, engine: r.engine || engine || null, modelSize: r.model_size || modelSize, seed: r.seed ?? seed ?? null } };
}

async function poll(id, deps = {}) {
  const r = await request('GET', `/history/${encodeURIComponent(id)}`, {}, deps);
  return { id, status: r.status, error: r.error || null, duration: r.duration ?? null, done: ['completed', 'complete', 'succeeded', 'success'].includes(String(r.status).toLowerCase()) || Boolean(r.audio_path && !r.error), failed: ['failed', 'error', 'cancelled'].includes(String(r.status).toLowerCase()) };
}

/** 끝난 생성의 오디오를 받아 자산함(음성 분류)에 넣는다. 출처에 voicebox 생성 ID와 입력을 남긴다. */
async function collect(box, { id, name, params } = {}, deps = {}) {
  const res = await request('GET', `/audio/${encodeURIComponent(id)}`, { raw: true, timeoutMs: 120000 }, deps);
  const type = String(res.headers.get('content-type') || 'audio/wav').split(';')[0];
  const ext = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/flac': 'flac' }[type] || 'wav';
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > LIMITS.audioBytes) throw new Error('생성 오디오가 256 MiB를 넘습니다.');
  const label = String(name || `voice-${id}`).replace(/[\\/:*?"<>|]/g, '_').slice(0, 100);
  return (deps.assets || require('./assets')).add(box, { name: `${label}.${ext}`, data: buf, category: 'voice', source: { tool: 'voicebox', ref: id, params } }, deps);
}

module.exports = { DEFAULT_URL, SAFE_MODEL_SIZE, base, status, profiles, transcribe, clone, generate, poll, collect };
