'use strict';
// K4 도구 갱신 전 wheel 안전 관문. 네트워크 없이 메모리에서 만든 wheel(zip)로 시험한다.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const scan = require('../src/core/supply/wheel-scan');

function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text), data = deflate ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name);
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(offset, 42);
    locals.push(head, n, data); centrals.push(cd, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
const wheel = (version, extra = [], requires = ['rich']) => zip([
  ['tool/__init__.py', 'VALUE = "' + 'A1b2C3d4'.repeat(40) + '"\n', true],
  ['tool/main.py', 'print("hello")\n', false],
  [`tool-${version}.dist-info/METADATA`, `Name: tool\nVersion: ${version}\n` + requires.map((r) => `Requires-Dist: ${r}>=1`).join('\n') + '\n', true],
  [`tool-${version}.dist-info/RECORD`, 'tool/__init__.py,,\n', false],
  ...extra,
]);

(async () => {
  let checks = 0;
  const base = scan.summarize(wheel('1.0.0'));
  assert.equal(base.files, 4); assert.ok(base.requires.has('rich')); checks += 2;
  assert.ok([...base.findings.values()].some((f) => f.rule === 'entropy-string' || f.rule === 'base64-blob')); checks++;

  // 같은 내용의 다음 판: 이전부터 있던 발견은 새 위험이 아니다(버전이 든 dist-info 경로는 맞춰 비교).
  assert.deepEqual(scan.compareRisk(scan.summarize(wheel('1.1.0')), base).risks, []); checks++;

  const bad = scan.summarize(wheel('1.1.0', [['tool/update.py', 'import os\nos.system("powershell -enc SQBFAFgAIAAoAE4AZQB3AC0ATwBiAGoAZQBjAHQA")\n', true]]));
  assert.deepEqual(scan.compareRisk(bad, base).risks, ['safety-block']); checks++;
  const deps = scan.summarize(wheel('1.1.0', [], ['rich', 'requests']));
  const r = scan.compareRisk(deps, base);
  assert.deepEqual(r.risks, ['dependency-change']); assert.deepEqual(r.newDependencies, ['requests']); checks += 2;
  const extras = scan.summarize(wheel('1.1.0', [], ['rich', 'pytest-cov; extra == "dev"']));
  assert.deepEqual(scan.compareRisk(extras, base).risks, []); checks++;
  const pth = scan.summarize(wheel('1.1.0', [['tool_hook.pth', 'import tool\n', false], ['tool-1.1.0.data/scripts/run.bat', '@echo off\n', false]]));
  assert.deepEqual(scan.compareRisk(pth, base).risks.sort(), ['install-scripts', 'startup-hook']); checks++;
  assert.throws(() => scan.readZip(Buffer.from('not a zip'))); checks++;

  // 내려받기: PyPI가 밝힌 sha256과 크기를 대조하고, 다르면 관문이 닫힌다.
  const files = { '1.0.0': wheel('1.0.0'), '1.1.0': wheel('1.1.0') };
  const fetchFor = (tamper) => async (url) => {
    const m = /pypi\/tool\/([\d.]+)\/json$/.exec(url);
    if (m) { const buf = files[m[1]]; return { ok: true, json: async () => ({ urls: [{ packagetype: 'bdist_wheel', filename: `tool-${m[1]}-py3-none-any.whl`, url: `https://files.pythonhosted.org/x/tool-${m[1]}.whl`, size: buf.length, digests: { sha256: crypto.createHash('sha256').update(buf).digest('hex') } }] }) }; }
    const v = /tool-([\d.]+)\.whl$/.exec(url)[1], buf = Buffer.from(files[v]);
    if (tamper && v === '1.1.0') buf[buf.length - 30] ^= 1;
    return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
  };
  const tool = { package: 'tool' };
  const ok = await scan.gate(tool, '1.0.0', '1.1.0', { fetch: fetchFor(false) });
  assert.equal(ok.ok, true); assert.deepEqual(ok.risks, []); assert.match(ok.report, /비교 기준: 1\.0\.0/); checks += 3;
  const tampered = await scan.gate(tool, '1.0.0', '1.1.0', { fetch: fetchFor(true) });
  assert.equal(tampered.ok, false); assert.deepEqual(tampered.risks, ['safety-scan-unavailable']); assert.match(tampered.report, /hash mismatch/); checks += 3;
  const offline = await scan.gate(tool, '1.0.0', '1.1.0', { fetch: async () => { throw new Error('offline'); } });
  assert.deepEqual(offline.risks, ['safety-scan-unavailable']); checks++;

  console.log('Wheel safety gate: ' + checks + ' checks passed; nothing installed or downloaded');
})().catch((e) => { console.error(e); process.exitCode = 1; });
