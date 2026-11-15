// 원본 그대로의 외부 도구(K4) 갱신 전 안전 관문: 새 버전과 설치된 버전의 PyPI wheel을 내려받아(설치하지 않고) 해시를 대조한 뒤
// script-safety로 훑는다. 이전 판에 없던 발견·새 의존성·시작 시 실행 파일(.pth)·설치 스크립트가 생기면 위험으로 돌려 사람 승인으로 보낸다.
// 큰 패키지는 원래 base64·고엔트로피 문자열을 품고 있으므로 판끼리의 차이만 본다. 내려받기·검사가 안 되면 통과로 치지 않는다(fail closed).
'use strict';
const crypto = require('crypto');
const zlib = require('zlib');
const safety = require('./script-safety');

const LIMITS = { wheelBytes: 64 * 1024 * 1024, fileBytes: 1024 * 1024, totalBytes: 96 * 1024 * 1024, entries: 20000 };
const TEXT = /\.(py|pyi|js|cjs|mjs|json|sh|bash|ps1|bat|cmd|toml|cfg|txt|pth)$|(^|\/)(METADATA|RECORD|WHEEL|entry_points\.txt)$/i;

/** 최소 zip 읽기(wheel = zip). 중앙 디렉터리만 믿고, 압축 0(stored)·8(deflate)만 연다. */
function readZip(buf, limits = LIMITS) {
  const min = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip end record not found');
  const count = buf.readUInt16LE(eocd + 10), cdOffset = buf.readUInt32LE(eocd + 16);
  if (count > limits.entries) throw new Error('too many zip entries');
  const files = [];
  let p = cdOffset, total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip central directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const entry = { name, size: usize, text: null };
    files.push(entry);
    if (!TEXT.test(name) || usize > limits.fileBytes) continue;
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('bad zip local header: ' + name);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.slice(start, start + csize);
    if ((total += usize) > limits.totalBytes) throw new Error('zip text exceeds budget');
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: limits.fileBytes }) : null;
    if (!data) throw new Error('unsupported zip method ' + method + ': ' + name);
    entry.text = data.toString('utf8');
  }
  return files;
}

// dist-info·data 폴더 이름에는 버전이 들어가므로 판끼리 비교할 때 지운다.
const normal = (name) => name.replace(/^[^/]+-[^/-]+\.(dist-info|data)\//, '<$1>/');
// extras(`; extra == "dev"`)는 기본 설치에 들어오지 않으므로 의존성 변화로 세지 않는다.
const requirement = (line) => /;\s*.*\bextra\s*==/.test(line) ? undefined : (/^Requires-Dist:\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line) || [])[1];

/** wheel 하나의 요약: 위험 발견(파일·규칙), 의존성 이름, .pth, 설치 스크립트(*.data/scripts). */
function summarize(buf) {
  const files = readZip(buf);
  const findings = new Map(), requires = new Set(), pth = [], scripts = [];
  for (const f of files) {
    const key = normal(f.name);
    if (/\.pth$/i.test(f.name)) pth.push(key);
    if (/^[^/]+\.data\/scripts\//.test(f.name)) scripts.push(key);
    if (f.text === null) continue;
    if (/\.dist-info\/METADATA$/.test(f.name)) for (const line of f.text.split(/\r?\n/)) { const r = requirement(line); if (r) requires.add(r.toLowerCase().replace(/[._]/g, '-')); }
    if (/\.dist-info\/RECORD$/.test(f.name)) continue;
    for (const x of safety.scanText(f.text, { path: f.name }).findings || []) findings.set(key + '#' + x.rule, { path: key, rule: x.rule, severity: x.severity, line: x.line, excerpt: x.excerpt });
  }
  return { files: files.length, findings, requires, pth, scripts };
}

/** 새 판에만 있는 위험. 이전 판 요약이 없으면(처음 설치 등) 새 판 전체를 본다. */
function compareRisk(next, prev) {
  const fresh = [...next.findings].filter(([k]) => !prev || !prev.findings.has(k)).map(([, v]) => v);
  const deps = [...next.requires].filter((r) => !prev || !prev.requires.has(r));
  const risks = new Set();
  if (fresh.some((f) => f.severity === 'block')) risks.add('safety-block');
  if (fresh.some((f) => f.severity === 'review')) risks.add('safety-review');
  if (prev && deps.length) risks.add('dependency-change');
  if (next.pth.some((x) => !prev || !prev.pth.includes(x))) risks.add('startup-hook');
  if (next.scripts.some((x) => !prev || !prev.scripts.includes(x))) risks.add('install-scripts');
  return { risks: [...risks], findings: fresh.slice(0, 20), newDependencies: deps.slice(0, 20) };
}

/** PyPI의 그 버전 wheel 하나(순수 파이썬 우선). 크기 한도 안에서 받아 PyPI가 밝힌 sha256과 대조한다. */
async function download(pkg, version, deps = {}) {
  const get = deps.fetch || fetch;
  const res = await get(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/${encodeURIComponent(version)}/json`, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'ai-hub' } });
  if (!res.ok) throw new Error(`PyPI ${pkg} ${version} HTTP ${res.status}`);
  const wheels = ((await res.json()).urls || []).filter((u) => u.packagetype === 'bdist_wheel' && !u.yanked);
  const pick = wheels.find((u) => /-py3-none-any\.whl$/.test(u.filename)) || (wheels.length === 1 ? wheels[0] : null);
  if (!pick) throw new Error(wheels.length ? 'no single pure-python wheel to scan' : 'no wheel');
  const sha = pick.digests && pick.digests.sha256;
  if (!/^[a-f0-9]{64}$/.test(sha || '') || !(pick.size > 0) || pick.size > LIMITS.wheelBytes) throw new Error('wheel digest or size missing/out of bounds');
  if (!/^https:\/\/files\.pythonhosted\.org\//.test(pick.url || '')) throw new Error('unexpected wheel host');
  const bin = await get(pick.url, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'ai-hub' } });
  if (!bin.ok) throw new Error(`wheel HTTP ${bin.status}`);
  const buf = Buffer.from(await bin.arrayBuffer());
  if (buf.length !== pick.size || crypto.createHash('sha256').update(buf).digest('hex') !== sha) throw new Error('wheel hash mismatch');
  return { buf, filename: pick.filename, sha256: sha };
}

/** 관문: { ok, risks, report }. 실패는 'safety-scan-unavailable' 위험으로 돌려 자동 적용을 막는다. */
async function gate(tool, from, to, deps = {}) {
  try {
    const next = await download(tool.package, to, deps);
    let prev = null;
    if (from) { try { prev = summarize((await download(tool.package, from, deps)).buf); } catch { prev = null; } }
    const result = compareRisk(summarize(next.buf), prev);
    if (from && !prev) result.risks.push('safety-baseline-unavailable');
    const lines = [`검사한 wheel: ${next.filename} (sha256 ${next.sha256.slice(0, 16)}…)`, `비교 기준: ${prev ? from : '없음 — 새 판 전체를 검사'}`,
      `새 위험 발견 ${result.findings.length}건${result.findings.length ? ': ' + result.findings.slice(0, 8).map((f) => `${f.rule}@${f.path}:${f.line}`).join(', ') : ''}`,
      `새 의존성: ${result.newDependencies.join(', ') || '없음'}`];
    return { ok: !result.risks.length, risks: result.risks, report: lines.join('\n') };
  } catch (e) {
    return { ok: false, risks: ['safety-scan-unavailable'], report: `안전 검사를 하지 못함: ${String(e.message || e).slice(0, 160)}` };
  }
}

module.exports = { LIMITS, readZip, summarize, compareRisk, download, gate };
