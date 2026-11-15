// 결과물 합치기. 계획(배치·시간표·검증)은 여기서 정하고, 픽셀·오디오·영상 렌더링은 추가 설치 없이 Hub 화면(Chromium의
// canvas·OfflineAudioContext·MediaRecorder)이 한 뒤 결과를 자산함에 넣는다. 엔진 임포트 묶음은 파일 복사라 여기서 끝낸다.
// 합친 결과의 출처에는 재료 자산 ID(parents)와 계획을 남긴다.
'use strict';
const fs = require('fs');
const path = require('path');

const LIMITS = { frames: 1024, sheetPx: 8192, tracks: 64, clips: 512, seconds: 1800, scenes: 200 };

/** 스프라이트 시트 배치: 프레임 크기가 같다는 전제로 격자를 만든다. 다른 크기는 가장 큰 칸에 가운데 맞춤. */
function spriteSheet(frames, { columns, padding = 0, name = 'sheet' } = {}) {
  if (!Array.isArray(frames) || !frames.length || frames.length > LIMITS.frames) throw new Error('프레임은 1~1024개여야 합니다.');
  const cellW = Math.max(...frames.map((f) => f.width | 0)), cellH = Math.max(...frames.map((f) => f.height | 0));
  if (!(cellW > 0 && cellH > 0)) throw new Error('프레임 크기를 알 수 없습니다.');
  const pad = Math.max(0, Math.min(64, padding | 0));
  const cols = Math.max(1, Math.min(frames.length, columns | 0 || Math.ceil(Math.sqrt(frames.length))));
  const rows = Math.ceil(frames.length / cols);
  const width = cols * cellW + (cols + 1) * pad, height = rows * cellH + (rows + 1) * pad;
  if (width > LIMITS.sheetPx || height > LIMITS.sheetPx) throw new Error(`시트가 ${LIMITS.sheetPx}px를 넘습니다(${width}×${height}). 열 수나 프레임 크기를 줄이세요.`);
  const cells = frames.map((f, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = pad + col * (cellW + pad), y = pad + row * (cellH + pad);
    return { asset: f.asset, index: i, x, y, w: cellW, h: cellH, drawX: x + ((cellW - f.width) >> 1), drawY: y + ((cellH - f.height) >> 1) };
  });
  // 엔진이 읽는 프레임 표(TexturePacker JSON-Hash 형식과 같은 모양).
  const atlas = { frames: Object.fromEntries(cells.map((c) => [`${name}_${String(c.index).padStart(3, '0')}`, { frame: { x: c.x, y: c.y, w: c.w, h: c.h }, sourceSize: { w: c.w, h: c.h } }])),
    meta: { image: `${name}.png`, size: { w: width, h: height }, format: 'RGBA8888', scale: '1' } };
  return { width, height, columns: cols, rows, cell: { w: cellW, h: cellH }, padding: pad, cells, atlas };
}

/** 오디오 믹스 시간표 검증: 트랙(음성·효과음·음악)마다 클립을 시작 시각에 놓는다. */
function audioMix(tracks, { sampleRate = 48000 } = {}) {
  if (!Array.isArray(tracks) || !tracks.length || tracks.length > LIMITS.tracks) throw new Error('트랙은 1~64개여야 합니다.');
  let clips = 0, end = 0;
  const out = tracks.map((t, i) => ({
    name: String(t.name || `track-${i + 1}`).slice(0, 60), gain: Math.max(0, Math.min(4, Number(t.gain ?? 1))), mute: Boolean(t.mute),
    clips: (t.clips || []).map((c) => {
      if (++clips > LIMITS.clips) throw new Error('클립이 512개를 넘습니다.');
      const start = Math.max(0, Number(c.start) || 0), duration = Number(c.duration);
      if (!c.asset) throw new Error('클립에 자산 ID가 없습니다.');
      if (!(duration > 0)) throw new Error('클립 길이를 알 수 없습니다: ' + c.asset);
      const fadeIn = Math.max(0, Math.min(duration / 2, Number(c.fadeIn) || 0)), fadeOut = Math.max(0, Math.min(duration / 2, Number(c.fadeOut) || 0));
      end = Math.max(end, start + duration);
      return { asset: c.asset, start, duration, offset: Math.max(0, Number(c.offset) || 0), gain: Math.max(0, Math.min(4, Number(c.gain ?? 1))), fadeIn, fadeOut };
    }),
  }));
  if (end > LIMITS.seconds) throw new Error('믹스가 30분을 넘습니다.');
  if (![22050, 44100, 48000].includes(sampleRate)) throw new Error('샘플레이트는 22050·44100·48000 중 하나여야 합니다.');
  return { sampleRate, duration: end, tracks: out, parents: [...new Set(out.flatMap((t) => t.clips.map((c) => c.asset)))] };
}

/** 이미지+음성 영상(애니매틱): 장면마다 이미지 하나와 대사(선택), 길이는 대사 길이+여백. */
function imageVoiceVideo(scenes, { width = 1280, height = 720, fps = 30, gap = 0.4 } = {}) {
  if (!Array.isArray(scenes) || !scenes.length || scenes.length > LIMITS.scenes) throw new Error('장면은 1~200개여야 합니다.');
  if (![[1280, 720], [1920, 1080], [1080, 1920], [1024, 1024]].some(([w, h]) => w === width && h === height)) throw new Error('해상도는 1280×720·1920×1080·1080×1920·1024×1024 중 하나입니다.');
  if (![24, 30, 60].includes(fps)) throw new Error('fps는 24·30·60 중 하나입니다.');
  let t = 0;
  const out = scenes.map((s, i) => {
    if (!s.image) throw new Error(`${i + 1}번 장면에 이미지가 없습니다.`);
    const voice = s.voice ? { asset: s.voice, duration: Number(s.voiceDuration) } : null;
    if (voice && !(voice.duration > 0)) throw new Error(`${i + 1}번 장면의 대사 길이를 알 수 없습니다.`);
    const duration = Math.max(Number(s.duration) || 0, voice ? voice.duration + gap : 0, 1);
    const scene = { image: s.image, voice, start: t, duration, caption: s.caption ? String(s.caption).slice(0, 300) : undefined, motion: ['none', 'zoom-in', 'pan-left', 'pan-right'].includes(s.motion) ? s.motion : 'none' };
    t += duration;
    return scene;
  });
  if (t > LIMITS.seconds) throw new Error('영상이 30분을 넘습니다.');
  return { width, height, fps, duration: t, scenes: out, parents: [...new Set(out.flatMap((s) => [s.image, s.voice?.asset].filter(Boolean)))] };
}

// 엔진별 폴더 배치. 메타(.meta·.import)는 엔진이 다시 만들므로 넣지 않는다.
const ENGINE_DIRS = {
  unity: { root: 'Assets/Generated', dirs: { voice: 'Audio/Voice', sound: 'Audio/SFX', image: 'Sprites', texture: 'Textures', vector: 'UI/Icons', video: 'Video', model: 'Models', animation: 'Animations', level: 'Levels', font: 'Fonts', text: 'Localization', shader: 'Shaders' } },
  unreal: { root: 'Content/Generated', dirs: { voice: 'Audio/Voice', sound: 'Audio/SFX', image: 'Textures/Sprites', texture: 'Textures', vector: 'UI/Icons', video: 'Movies', model: 'Meshes', animation: 'Animations', level: 'Data/Levels', font: 'Fonts', text: 'Localization', shader: 'Shaders' } },
  godot: { root: 'generated', dirs: { voice: 'audio/voice', sound: 'audio/sfx', image: 'sprites', texture: 'textures', vector: 'ui/icons', video: 'video', model: 'models', animation: 'animations', level: 'levels', font: 'fonts', text: 'localization', shader: 'shaders' } },
};

/** 엔진 임포트 묶음: 고른 자산을 엔진 폴더 구조로 복사하고 출처 표(resource-manifest.json)를 함께 둔다. 대상 폴더는 비어 있어야 한다. */
async function engineBundle(box, ids, { engine, target } = {}, deps = {}) {
  const layout = ENGINE_DIRS[engine];
  if (!layout) throw new Error('엔진은 unity·unreal·godot 중 하나입니다.');
  if (!path.isAbsolute(target || '')) throw new Error('내보낼 폴더의 절대 경로가 필요합니다.');
  if (!Array.isArray(ids) || !ids.length) throw new Error('묶을 자산을 고르세요.');
  const assets = deps.assets || require('./assets');
  try { if ((await fs.promises.readdir(target)).length) throw new Error('내보낼 폴더가 비어 있지 않습니다. 기존 파일을 덮어쓰지 않습니다.'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const rows = [], used = new Set();
  for (const id of [...new Set(ids)]) {
    const { item, path: src } = await assets.pathOf(box, id, deps);
    const base = item.name.replace(/[\\/:*?"<>|]/g, '_');
    let rel = path.posix.join(layout.root, layout.dirs[item.category], base);
    for (let n = 2; used.has(rel.toLowerCase()); n++) rel = path.posix.join(layout.root, layout.dirs[item.category], base.replace(/(\.[^.]+)?$/, `_${n}$1`));
    used.add(rel.toLowerCase());
    const dest = path.join(target, ...rel.split('/'));
    await fs.promises.mkdir(path.dirname(dest), { recursive: true });
    await fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
    rows.push({ id: item.id, category: item.category, path: rel, sha256: item.sha256, source: item.source, parents: item.parents });
  }
  const manifest = { schemaVersion: 1, engine, box, createdAt: new Date((deps.now || Date.now)()).toISOString(), files: rows };
  await fs.promises.writeFile(path.join(target, layout.root, 'resource-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return { engine, target, files: rows.length, manifest: path.posix.join(layout.root, 'resource-manifest.json') };
}

module.exports = { LIMITS, ENGINE_DIRS, spriteSheet, audioMix, imageVoiceVideo, engineBundle };
