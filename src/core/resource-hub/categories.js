// 리소스 허브의 분류. 리소스마다 결과물 형식·미리보기·만드는 도구·합치는 방법이 달라서 분류마다 따로 둔다.
// 생성은 각 원본 도구(voicebox, ComfyUI, MCP, Herdr 에이전트, 시각 노드 에디터)가 하고,
// Hub는 Herdr처럼 한 화면에서 상태를 보고 결과물을 자산함에 모아 합친다.
// 같은 확장자가 여러 분류에 있으면(png: 이미지·텍스처, json: 맵·텍스트·애니메이션, fbx: 모델·애니메이션, webm: 효과음·동영상)
// 넣을 때 고른 분류를 따르고, 고르지 않으면 아래 순서의 첫 분류가 된다.
'use strict';

const CATEGORIES = {
  voice: {
    label: '음성', detail: '대사·내레이션·목소리 복제', preview: 'audio',
    types: { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm' },
    tools: ['voicebox'], combine: ['audio-mix', 'image-voice-video'],
  },
  sound: {
    label: '효과음·음악', detail: 'SFX·BGM·앰비언스', preview: 'audio',
    types: { wav: 'audio/wav', ogg: 'audio/ogg', mp3: 'audio/mpeg', flac: 'audio/flac', webm: 'audio/webm' },
    tools: ['comfyui', 'import'], combine: ['audio-mix'],
  },
  image: {
    label: '이미지', detail: '일러스트·스프라이트 프레임·UI 이미지', preview: 'image',
    types: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' },
    tools: ['comfyui', 'image-mcp', 'herdr-agent'], combine: ['sprite-sheet', 'image-voice-video'],
  },
  texture: {
    label: '텍스처·머티리얼', detail: '타일·PBR 맵(색·노멀·거칠기)', preview: 'image',
    types: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', tga: 'image/x-tga', exr: 'image/x-exr', dds: 'image/vnd-ms.dds', ktx2: 'image/ktx2' },
    tools: ['comfyui', 'import'], combine: [],
  },
  vector: {
    label: '벡터·UI 아이콘', detail: 'SVG 아이콘·로고·UI 조각', preview: 'image',
    types: { svg: 'image/svg+xml' },
    tools: ['image-mcp', 'herdr-agent', 'import'], combine: ['sprite-sheet'],
  },
  video: {
    label: '동영상', detail: '컷신·예고·애니매틱', preview: 'video',
    types: { webm: 'video/webm', mp4: 'video/mp4' },
    tools: ['comfyui', 'compose'], combine: [],
  },
  model: {
    label: '모델링', detail: '3D 메시·소품·캐릭터', preview: 'file',
    types: { glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'model/obj', fbx: 'application/octet-stream', stl: 'model/stl', blend: 'application/x-blender' },
    tools: ['comfyui', 'blender-mcp', 'import'], combine: [],
  },
  animation: {
    label: '애니메이션·모션', detail: '모션 캡처·리그 애니메이션·Lottie·Spine', preview: 'file',
    types: { bvh: 'application/octet-stream', fbx: 'application/octet-stream', glb: 'model/gltf-binary', json: 'application/json', atlas: 'text/plain', skel: 'application/octet-stream' },
    tools: ['blender-mcp', 'import'], combine: [],
  },
  level: {
    label: '맵·레벨', detail: '타일맵·레벨 배치·노드 그래프', preview: 'file',
    types: { json: 'application/json', tmx: 'application/xml', tsx: 'application/xml', ldtk: 'application/json', tscn: 'text/plain' },
    tools: ['visual-editor', 'import'], combine: [],
  },
  font: {
    label: '폰트', detail: '게임·UI 글꼴', preview: 'file',
    types: { ttf: 'font/ttf', otf: 'font/otf', woff2: 'font/woff2', woff: 'font/woff' },
    tools: ['import'], combine: [],
  },
  text: {
    label: '대사·현지화', detail: '대본·대사표·번역 문자열', preview: 'text',
    types: { json: 'application/json', csv: 'text/csv', tsv: 'text/tab-separated-values', po: 'text/x-gettext-translation', md: 'text/markdown', txt: 'text/plain', yaml: 'application/yaml', yml: 'application/yaml' },
    tools: ['offload', 'herdr-agent', 'import'], combine: ['audio-mix'],
  },
  shader: {
    label: '셰이더·VFX', detail: '셰이더 코드·파티클 설정', preview: 'text',
    types: { hlsl: 'text/plain', glsl: 'text/plain', wgsl: 'text/plain', shader: 'text/plain', shadergraph: 'application/json', vfx: 'application/json' },
    tools: ['offload', 'herdr-agent', 'import'], combine: [],
  },
};
// 분류를 가로지르는 합치기: 엔진 임포트 묶음.
const CROSS = ['engine-bundle'];

function ids() { return Object.keys(CATEGORIES); }
function get(id) {
  const c = CATEGORIES[id];
  if (!c) throw new Error('알 수 없는 리소스 분류: ' + id);
  return c;
}
/** 확장자로 분류와 MIME을 정한다. 고른 분류(hint)가 그 확장자를 받으면 그것을 따른다. */
function classify(fileName, hint) {
  const base = String(fileName || '').toLowerCase();
  if (!base.includes('.')) return null;
  const ext = base.split('.').pop();
  if (hint && CATEGORIES[hint] && CATEGORIES[hint].types[ext]) return { category: hint, ext, mime: CATEGORIES[hint].types[ext] };
  for (const [category, c] of Object.entries(CATEGORIES)) if (c.types[ext]) return { category, ext, mime: c.types[ext] };
  return null;
}

module.exports = { CATEGORIES, CROSS, ids, get, classify };
