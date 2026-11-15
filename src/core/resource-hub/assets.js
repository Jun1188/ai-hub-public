// 리소스 자산함: 도구마다 흩어지는 결과물을 프로젝트(상자)별로 한곳에 모은다. 파일은 Hub 데이터 폴더에 복사하고,
// 출처(도구·입력·시드·목소리·부모 자산)와 해시를 manifest.json에 남겨 합치기·엔진 묶음·재생성의 근거로 쓴다.
// 지우기는 되돌릴 수 있게 .trash로 옮긴다. 상자 이름은 경로가 되므로 좁은 문자만 받는다.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const categories = require('./categories');

const LIMITS = { fileBytes: 512 * 1024 * 1024, items: 5000, name: 120, params: 16 * 1024 };
const BOX = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function rootOf(deps = {}) { return deps.root || path.join(require('../paths').hubDataDir(), 'resource-assets'); }
function boxDir(box, deps) {
  if (!BOX.test(box || '')) throw new Error('자산함 이름은 영문 소문자·숫자·-_ 64자 이내여야 합니다.');
  return path.join(rootOf(deps), box);
}
const manifestOf = (dir) => path.join(dir, 'manifest.json');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// 같은 상자의 manifest 쓰기는 이 프로세스 안에서 차례로 한다(여러 도구 결과가 동시에 들어와도 행을 잃지 않게).
const chains = new Map();
function serial(dir, fn) {
  const next = (chains.get(dir) || Promise.resolve()).then(fn);
  chains.set(dir, next.catch(() => {}));
  return next;
}
async function read(dir) {
  const v = await require('../atomic-file').readJsonOrQuarantine(manifestOf(dir), { schemaVersion: 1, items: [] });
  if (v.schemaVersion !== 1 || !Array.isArray(v.items)) throw new Error('자산함 manifest 형식이 다릅니다: ' + dir);
  return v;
}
const write = (dir, v) => require('../atomic-file').writeAtomic(manifestOf(dir), JSON.stringify(v, null, 1));

async function list(box, { category } = {}, deps = {}) {
  const items = (await read(boxDir(box, deps))).items;
  return category ? items.filter((x) => x.category === category) : items;
}
async function boxes(deps = {}) {
  try { return (await fs.promises.readdir(rootOf(deps), { withFileTypes: true })).filter((d) => d.isDirectory() && BOX.test(d.name)).map((d) => d.name).sort(); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}

function cleanSource(source = {}) {
  const tool = String(source.tool || 'import').slice(0, 40);
  const params = source.params === undefined ? undefined : JSON.parse(JSON.stringify(source.params));
  if (params !== undefined && Buffer.byteLength(JSON.stringify(params)) > LIMITS.params) throw new Error('출처 입력 기록이 16 KiB를 넘습니다.');
  return { tool, ref: source.ref ? String(source.ref).slice(0, 200) : undefined, params };
}

/** 결과물 하나를 상자에 넣는다. data(Buffer) 또는 from(이미 있는 파일 경로) 중 하나. */
async function add(box, { name, data, from, category, source, parents = [] } = {}, deps = {}) {
  const dir = boxDir(box, deps);
  const label = String(name || (from && path.basename(from)) || '').slice(0, LIMITS.name);
  const kind = categories.classify(label, category);
  if (!kind) throw new Error('지원하지 않는 리소스 형식입니다: ' + label);
  let buf = data;
  if (!buf) {
    if (!from || !path.isAbsolute(from)) throw new Error('가져올 파일의 절대 경로가 필요합니다.');
    const st = await fs.promises.lstat(from);
    if (!st.isFile() || st.isSymbolicLink()) throw new Error('일반 파일만 가져올 수 있습니다.');
    if (st.size > LIMITS.fileBytes) throw new Error('파일이 512 MiB를 넘습니다.');
    buf = await fs.promises.readFile(from);
  }
  if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('빈 결과물은 넣지 않습니다.');
  if (buf.length > LIMITS.fileBytes) throw new Error('결과물이 512 MiB를 넘습니다.');
  const clean = cleanSource(source);
  return serial(dir, async () => {
    const v = await read(dir);
    if (v.items.length >= LIMITS.items) throw new Error('자산함 항목이 5000개를 넘습니다. 정리한 뒤 넣으세요.');
    const known = new Set(v.items.map((x) => x.id));
    const missing = parents.filter((p) => !known.has(p));
    if (missing.length) throw new Error('부모 자산이 이 상자에 없습니다: ' + missing.join(', '));
    const id = 'a-' + crypto.randomBytes(6).toString('hex');
    const file = path.join('files', `${id}.${kind.ext}`);
    await fs.promises.mkdir(path.join(dir, 'files'), { recursive: true });
    const tmp = path.join(dir, file + '.tmp');
    await fs.promises.writeFile(tmp, buf);
    await fs.promises.rename(tmp, path.join(dir, file));
    const item = { id, category: kind.category, mime: kind.mime, name: label, file: file.split(path.sep).join('/'), bytes: buf.length,
      sha256: sha(buf), source: clean, parents: [...parents], createdAt: new Date((deps.now || Date.now)()).toISOString() };
    v.items.push(item);
    await write(dir, v);
    return item;
  });
}

/** 상자 안의 실제 파일 경로. manifest 밖의 경로는 돌려주지 않는다. */
async function pathOf(box, id, deps = {}) {
  const dir = boxDir(box, deps);
  const item = (await read(dir)).items.find((x) => x.id === id);
  if (!item) throw new Error('자산을 찾지 못했습니다: ' + id);
  const full = path.resolve(dir, item.file);
  if (!full.startsWith(path.resolve(dir, 'files') + path.sep)) throw new Error('자산 경로가 상자 밖입니다.');
  return { item, path: full };
}

/** 지우기 대신 .trash로 옮긴다. 다른 자산의 부모이면 거절한다. */
async function remove(box, id, deps = {}) {
  const dir = boxDir(box, deps);
  return serial(dir, async () => {
    const v = await read(dir);
    const item = v.items.find((x) => x.id === id);
    if (!item) throw new Error('자산을 찾지 못했습니다: ' + id);
    const children = v.items.filter((x) => x.parents.includes(id)).map((x) => x.id);
    if (children.length) throw new Error('이 자산으로 만든 결과물이 있어 옮기지 않습니다: ' + children.join(', '));
    await fs.promises.mkdir(path.join(dir, '.trash'), { recursive: true });
    await fs.promises.rename(path.join(dir, item.file), path.join(dir, '.trash', path.basename(item.file)));
    v.items = v.items.filter((x) => x.id !== id);
    await write(dir, v);
    return { moved: path.join('.trash', path.basename(item.file)) };
  });
}

module.exports = { LIMITS, list, boxes, add, pathOf, remove };
