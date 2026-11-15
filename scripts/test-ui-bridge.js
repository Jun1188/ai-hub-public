'use strict';
// 렌더러가 부르는 window.hub.* 이름이 preload 브리지에 실제로 있는지 정적으로 대조한다.
// 없는 이름을 부르면 공용 call(fn)이 "fn is not a function"으로 끝난다(리소스 제작실 연결 목록, 1.32.66에서 수정).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.resolve(__dirname, '..');
const preload = fs.readFileSync(path.join(appRoot, 'electron', 'preload.cjs'), 'utf8');
const exposed = new Set([...preload.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map((m) => m[1]));
const files = ['ui', path.join('ui', 'tabs')].flatMap((dir) => fs.readdirSync(path.join(appRoot, dir)).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, f)));
const missing = [];
let used = 0;
for (const rel of files) {
  const text = fs.readFileSync(path.join(appRoot, rel), 'utf8');
  for (const m of text.matchAll(/window\.hub\.([A-Za-z_$][\w$]*)/g)) {
    used++;
    if (!exposed.has(m[1])) missing.push(`${rel.replace(/\\/g, '/')}: window.hub.${m[1]}`);
  }
}
assert.ok(exposed.size > 50 && used > 50, 'preload or renderer scan found too few names');
assert.deepEqual([...new Set(missing)], []);
console.log(`UI bridge: ${used} window.hub calls in ${files.length} files all exist in preload (${exposed.size} names)`);
