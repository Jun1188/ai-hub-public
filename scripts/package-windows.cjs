'use strict';
// Backport the bounded shell-path copy from electron-builder's multiUser.nsh
// for the pinned 25.1.8 build only. See electron-userland/electron-builder#7921.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const deps = path.join(__dirname,'..','node_modules');
const template = path.join(deps,'app-builder-lib','templates','nsis','multiUser.nsh');
const original = fs.readFileSync(template);
if (createHash('sha256').update(original).digest('hex') !== 'afa9046492317e72e79e022cdb1f42edba4687ea605300bfc01c002f3106201c') {
  throw Error('Review the installed NSIS template before packaging.');
}
const source = original.toString('utf8');
const patched = source.replace('System::Store S', 'Push $1\n      Push $2\n      StrCpy $2 0')
  .replace(/System::Call '\*\$2\(.*\r?\n +StrCpy \$0 \$1/, () =>
    "System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})p'\n      ${EndIf}\n      ${If} $2 != 0")
  .replace('System::Store L','Pop $2\n      Pop $1');
if (!patched.includes('lstrcpynW') || patched.includes('System::Store')) throw Error('Unexpected NSIS template');
fs.writeFileSync(template,patched);
try {
  execFileSync(process.execPath,[path.join(deps,'electron-builder','cli.js'),'--win',...process.argv.slice(2)],{stdio:'inherit'});
} finally {
  if (fs.readFileSync(template,'utf8') !== patched) throw Error('Concurrent build template change');
  fs.writeFileSync(template,original);
}
