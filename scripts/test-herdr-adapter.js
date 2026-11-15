'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-herdr-')),fake=path.join(root,'herdr.exe');fs.writeFileSync(fake,'fixture');
const calls=[];let status='idle',screen='› ready',fail=null,startFail=null,gone=false;
const filename=path.resolve(__dirname,'../src/core/herdr.js');
const realRequire=require;
// Packaged layout: <root>/resources/app/src/core next to <root>/resources/herdr. The home directory is empty.
const appCore=path.join(root,'resources','app','src','core'),bundledDir=path.join(root,'resources','herdr');
function load(env){const mod={exports:{}};
const sandbox={module:mod,exports:mod.exports,Buffer,process:{env:{PATH:'',...env},platform:'win32'},console,__dirname:appCore};
sandbox.require=name=>{
 if(name==='node:os')return{...os,homedir:()=>path.join(root,'home')};
 if(name==='node:child_process')return{execFile(exe,args,opts,callback){calls.push(args);queueMicrotask(()=>{
  if(args.includes('read'))return callback(null,Buffer.from(screen),Buffer.alloc(0));
  if(args.includes('start')&&startFail)return callback(Object.assign(Error('exit 1'),{code:1}),Buffer.alloc(0),Buffer.from(JSON.stringify({error:{code:startFail,message:'blocked during startup'}})));
  if(args.includes('get')&&gone)return callback(Object.assign(Error('exit 1'),{code:1}),Buffer.alloc(0),Buffer.from(JSON.stringify({error:{code:'agent_not_found',message:'no agent'}})));
  if(args.includes('prompt')&&fail)return callback(Object.assign(Error('exit 1'),{code:1}),Buffer.alloc(0),Buffer.from(JSON.stringify({error:{code:fail,message:fail}})));
  callback(null,Buffer.from(JSON.stringify({result:args.includes('get')?{agent:{agent_status:status,interactive_ready:true,pane_id:'w1:p1'}}:{agent:{agent_status:'done'}}})),Buffer.alloc(0));});},spawn(){throw Error('unexpected server start');}};
 if(name==='./paths')return{hubDataDir:()=>root};
 if(name==='./console-text')return{decode:b=>b.toString('utf8')};
 if(name==='./secret-scrub')return{sanitize:x=>x,scrub:x=>x};
 if(name==='./prompt-safety')return realRequire('../src/core/prompt-safety');
 return realRequire(name);
};
vm.runInNewContext(fs.readFileSync(filename,'utf8'),sandbox,{filename});
return mod.exports;}
const herdr=load({HERDR_BIN_PATH:fake});
(async()=>{
 let checks=0;const check=fn=>{fn();checks++;};
 // Default package: no override and no user install. Only the copy matching the shipped manifest is used.
 check(()=>assert.equal(load({}).locate(),null));
 fs.mkdirSync(bundledDir,{recursive:true});const own=path.join(bundledDir,'herdr.exe');fs.writeFileSync(own,'bundled fixture');
 const sha256=text=>crypto.createHash('sha256').update(text).digest('hex');
 const dll=path.join(bundledDir,'conpty','conpty.dll');fs.mkdirSync(path.dirname(dll));fs.writeFileSync(dll,'dll fixture');
 const manifest=(sha,extra={'conpty/conpty.dll':sha256('dll fixture')})=>fs.writeFileSync(path.join(bundledDir,'herdr-manifest.json'),JSON.stringify({version:'0.9.5',files:{'herdr.exe':sha,...extra}}));
 manifest(sha256('bundled fixture'));
 check(()=>assert.deepEqual({...load({}).locate()},{path:own,source:'bundled',version:'0.9.5'}));
 // A companion file that differs, is missing, or points outside the folder rejects the whole bundled copy.
 fs.writeFileSync(dll,'tampered');check(()=>assert.equal(load({}).locate().bundledRejected,true));
 fs.rmSync(dll);check(()=>assert.equal(load({}).locate().bundledRejected,true));
 fs.writeFileSync(dll,'dll fixture');check(()=>assert.equal(load({}).locate().source,'bundled'));
 manifest(sha256('bundled fixture'),{'../herdr.exe':sha256('fixture')});check(()=>assert.equal(load({}).locate().bundledRejected,true));
 manifest(sha256('bundled fixture'));
 check(()=>assert.equal(load({HERDR_BIN_PATH:fake}).locate().source,'env'));
 manifest('0'.repeat(64));
 check(()=>assert.deepEqual({...load({}).locate()},{path:null,source:null,bundledRejected:true}));
 const rejected=await load({}).inspect({action:'sessions'});
 check(()=>assert.equal(rejected.available,false));check(()=>assert.match(rejected.message,/다시 설치/));
 check(()=>assert.throws(()=>load({}).startSession('default'),/다시 설치/));
 const userExe=path.join(root,'home','.herdr','packages','standalone','current','herdr.exe');fs.mkdirSync(path.dirname(userExe),{recursive:true});fs.writeFileSync(userExe,'user');
 check(()=>assert.deepEqual({...load({}).locate()},{path:userExe,source:'user',bundledRejected:true}));
 fs.rmSync(path.join(root,'home'),{recursive:true});fs.rmSync(bundledDir,{recursive:true});
 check(()=>assert.throws(()=>herdr.command({action:'prompt',session:'--remote',target:'w1:p1',prompt:'x'})));
 check(()=>assert.throws(()=>herdr.command({action:'prompt',session:'default',target:'w1:p1;bad',prompt:'x'})));
 const input={requestId:crypto.randomUUID(),action:'prompt',session:'default',target:'w1:p1',prompt:'--literal text',wait:true,until:'done',timeoutMs:1000};
 // Real 0.9.5 syntax: TEXT is the positional right after TARGET (a leading '-' is accepted there), options follow, no `--`.
 const args=herdr.command(input),at=args.indexOf('prompt');check(()=>assert.equal(args.slice(at,at+4).join('|'),'prompt|w1:p1|--literal text|--wait'));check(()=>assert.equal(args.includes('--'),false));
 check(()=>assert.equal(args.filter((a,i)=>args[i-1]==='--until').join('|'),'idle|done|blocked'));
 const job=herdr.submit(input);herdr.submit(input);
 await new Promise(resolve=>setTimeout(resolve,20));
 check(()=>assert.equal(herdr.status(job.id).state,'succeeded'));
 check(()=>assert.equal(calls.filter(a=>a.includes('prompt')).length,1));
 check(()=>assert.throws(()=>herdr.submit({...input,prompt:'changed'}),/requestId/));
 status='working';const busy=herdr.submit({...input,requestId:crypto.randomUUID()});
 await new Promise(resolve=>setTimeout(resolve,20));
 check(()=>assert.equal(herdr.status(busy.id).state,'failed'));
 check(()=>assert.equal(calls.filter(a=>a.includes('prompt')).length,1));
 check(()=>assert.throws(()=>herdr.command({...input,timeoutMs:1})));
 // Official Claude Code install directory: added to new panes only when claude.exe is there and the directory is not already on PATH.
 const split={action:'split',session:'default',target:'w1:p1',direction:'right'},localBin=path.join(root,'home','.local','bin');
 check(()=>assert.equal(herdr.command(split).includes('--env'),false));
 fs.mkdirSync(localBin,{recursive:true});fs.writeFileSync(path.join(localBin,'claude.exe'),'x');
 const withEnv=load({HERDR_BIN_PATH:fake,PATH:'C:\\Windows'}).command(split);
 check(()=>assert.equal(withEnv.at(-2),'--env'));check(()=>assert.equal(withEnv.at(-1),'PATH='+localBin+path.delimiter+'C:\\Windows'));
 check(()=>assert.equal(load({HERDR_BIN_PATH:fake,PATH:'C:\\Windows'+path.delimiter+localBin+'\\'}).command(split).includes('--env'),false));
 const sameId=crypto.randomUUID(),first=load({HERDR_BIN_PATH:fake,PATH:'C:\\A'}).submit({...split,requestId:sameId});await new Promise(resolve=>setTimeout(resolve,20));
 check(()=>assert.equal(load({HERDR_BIN_PATH:fake,PATH:'C:\\B'}).submit({...split,requestId:sameId}).fingerprint,first.fingerprint));
 fs.rmSync(path.join(root,'home'),{recursive:true});
 // Wording seen on the real CLIs (Antigravity, Codex).
 for(const text of['Do you trust the contents of this project?','Trust this folder?\n> Yes','Do you trust the files in this folder?'])check(()=>assert.equal(herdr.screenGate(text),'작업 폴더 신뢰 확인'));
 check(()=>assert.equal(herdr.screenGate('› explain trust regions in optimization'),''));
 // Screens Herdr reports as idle/ready: nothing is typed into them.
 status='idle';
 for(const text of['Do you trust the contents of this project?\n> Yes, I trust this folder','Choose the text style\n Syntax theme: Monokai','Select login method:','Update available 0.167.2 -> 0.169.0\n 2. Skip']){
  screen=text;const gated=herdr.submit({...input,requestId:crypto.randomUUID()});await new Promise(resolve=>setTimeout(resolve,20));
  check(()=>assert.equal(herdr.status(gated.id).state,'failed'));check(()=>assert.match(herdr.status(gated.id).error,/화면에 있어 전달하지 않았습니다/));
 }
 check(()=>assert.equal(calls.filter(a=>a.includes('prompt')).length,1));
 // Submitted but completion not observed: outcome-unknown, never a plain failure, and the same id does not send again.
 screen='› ready';
 for(const code of['timeout','agent_prompt_stalled']){
  fail=code;const unknownInput={...input,requestId:crypto.randomUUID()},before=calls.filter(a=>a.includes('prompt')).length,unknown=herdr.submit(unknownInput);await new Promise(resolve=>setTimeout(resolve,20));
  check(()=>assert.equal(herdr.status(unknown.id).state,'outcome-unknown'));check(()=>assert.match(herdr.status(unknown.id).error,/다시 보내지 마세요/));
  fail=null;check(()=>assert.equal(herdr.submit(unknownInput).state,'outcome-unknown'));check(()=>assert.equal(calls.filter(a=>a.includes('prompt')).length,before+1));
 }
 fail='agent_blocked';const refused=herdr.submit({...input,requestId:crypto.randomUUID()});await new Promise(resolve=>setTimeout(resolve,20));fail=null;
 check(()=>assert.equal(herdr.status(refused.id).state,'failed'));
 // Start that lands on a trust/update screen: the agent exists, so the receipt says started-and-waiting; a start with no agent stays failed.
 const start=()=>({requestId:crypto.randomUUID(),action:'start',session:'default',target:'w1:p1',name:'hub-agy',kind:'agy'});
 startFail='agent_not_ready';const waiting=herdr.submit(start());await new Promise(resolve=>setTimeout(resolve,20));
 check(()=>assert.equal(herdr.status(waiting.id).state,'succeeded'));check(()=>assert.equal(herdr.status(waiting.id).result.waitingForUser,true));
 gone=true;const dead=herdr.submit(start());await new Promise(resolve=>setTimeout(resolve,20));
 check(()=>assert.equal(herdr.status(dead.id).state,'failed'));check(()=>assert.equal(herdr.status(dead.id).code,'agent_not_ready'));
 startFail='spawn_failed';gone=false;const broken=herdr.submit(start());await new Promise(resolve=>setTimeout(resolve,20));startFail=null;
 check(()=>assert.equal(herdr.status(broken.id).state,'failed'));
 console.log('Herdr adapter: '+checks+' checks passed; no real CLI, agents or server started');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
