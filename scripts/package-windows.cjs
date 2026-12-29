'use strict';
// Use the locked builder's own NSIS template without modifying node_modules.
const {execFileSync}=require('node:child_process');
const cli=require('node:path').join(__dirname,'..','node_modules','electron-builder','cli.js');
execFileSync(process.execPath,[cli,'--win',...process.argv.slice(2)],{stdio:'inherit'});
