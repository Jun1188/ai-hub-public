'use strict';

const external={renderer:0,nodeHttp:0,nodeFetch:0};
function local(host) {
  return ['127.0.0.1','localhost','::1','[::1]'].includes(host);
}
function observeNode(){
  const dc=require('node:diagnostics_channel');
  dc.subscribe('http.client.request.start',({request})=>{
    if (!local(request.host)) external.nodeHttp++;
  });
  dc.subscribe('undici:request:create',({request})=>{
    if (!URL.canParse(request.origin) || !local(new URL(request.origin).hostname)) external.nodeFetch++;
  });
}
// Opt-in release CI observation. Normal launches do not enable this path.
function attach({app,window,config}) {
  const target = process.env.AIHUB_PUBLIC_VALIDATION;
  if (!target) return;
  const fs = require('node:fs');
  const path = require('node:path');
  if (!path.isAbsolute(target)) throw new Error('Validation report requires an absolute path');
  const errors=[];
  window.webContents.session.webRequest.onBeforeRequest((details,done)=>{
    const url=new URL(details.url);
    const cancel=/^(https?|wss?):$/.test(url.protocol) && !local(url.hostname);
    if(cancel) external.renderer++;
    done({cancel});
  });
  window.webContents.on('console-message',(...args)=>{
    const item=typeof args[0]==='object'&&'level' in args[0] ? args[0] : {level:args[1],message:args[2]};
    if(item.level===3||item.level==='error') errors.push(String(item.message).slice(0,300));
  });
  window.webContents.once('did-finish-load',()=>setTimeout(async()=>{
    let report;
    try {
      const cfg=config.load();
      const ui=await window.webContents.executeJavaScript(`({title:document.title,publicBanner:document.body.innerText.includes('공개 경량판'),visibleTabs:[...document.querySelectorAll('#tabs button[data-tab]')].filter(el=>!el.hidden).map(el=>el.dataset.tab),queueTabs:['done','followup'].every(id=>document.querySelectorAll('#tabs button[data-tab="'+id+'"]').length===1),dashboardReady:document.getElementById('tab-dashboard').innerText.includes('독립 프로필')})`);
      const screenshot=await window.webContents.capturePage();
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(target.replace(/\.json$/i,'')+'.png',screenshot.toPNG());
      ui.localTools=await window.webContents.executeJavaScript(`(async()=>{
        const el=id=>document.getElementById('lite-'+id);
        const open=name=>document.querySelector('[aria-controls="lite-'+name+'"]').click();
        open('web');
        await el('render').onclick();
        const web=!el('preview').hidden && el('preview').srcdoc.includes('extra--root') &&
          !el('preview').srcdoc.includes('<script src=');
        open('frame');
        await el('analyze').onclick();
        const frame=el('frame-result').textContent.includes('6300 µs');
        open('events');
        await el('read').onclick();
        const csv=el('csv-result').textContent.includes('4096 B') && el('csv-result').textContent.includes('512 B');
        open('events');
        const choose=(id,files)=>{
          const transfer=new DataTransfer();
          for(const f of files) transfer.items.add(f);
          el(id).files=transfer.files;
          return el(id).onchange();
        };
        open('game');
        const trace=['ProcessID,SwapChainAddress,TimeInSeconds,MsBetweenPresents',
          '1,0x1,0.0,10','2,0x2,0.01,12','1,0x1,0.03,30'].join('\\n');
        await choose('log',[new File([trace],'sample.csv')]);
        el('measure').click();
        const timing=el('game-output').textContent.includes('P99 30.00 ms') && el('game-output').textContent.includes('다른 대상 1개');
        open('media');
        choose('files',[new File(['same'],'one.dat'),new File(['same'],'two.dat')]);
        await el('inspect').onclick();
        const assets=el('media-output').textContent.includes('사본 1개');
        open('media');
        const pages={aider:'aider-project',creation:'cs-new',projects:'proj-add',pipelines:'pipe-list',
          skills:'skill-installed',history:'hist-refresh',selfimprove:'si-eval',source:'sym-root'};
        const restored=[];
        for(const [tab,id] of Object.entries(pages)){
          const button=document.querySelector('#tabs button[data-tab="'+tab+'"]');
          if(!button || button.hidden) continue;
          button.click();
          await new Promise(resolve=>setTimeout(resolve,300));
          const page=document.getElementById('tab-'+tab);
          if(page.classList.contains('active') && page.contains(document.getElementById(id)) &&
             page.getBoundingClientRect().width>0 && (!document.querySelector('[data-feature="engine-source"][hidden]'))) restored.push(tab);
        }
        document.querySelector('#tabs button[data-tab="dashboard"]').click();
        const config=await window.hub.configGet();
        const endpoints=await window.hub.netUrls();
        const isolation=config.ok && endpoints.ok && !('authToken' in config.data.hub) && !('token' in endpoints.data)
          && config.data.hub.requireAuth && !config.data.hub.lanAccess && endpoints.data.urls.length===1;
        return {sandbox:window.hub.sandboxed===true && typeof window.require==="undefined",web,frame,csv,timing,assets,isolation,restored:restored.length===Object.keys(pages).length,packages:el('packages').childElementCount===3};
      })()`);
      report={external,version:app.getVersion(),ui,errors,defaults:{mcp:cfg.hub.enabled,share:cfg.share.enabled,update:cfg.update.autoCheck,profile:cfg.hub.profile},dataDirectoryName:path.basename(require('../src/core/paths').hubDataDir()),screenshotSize:screenshot.getSize(),environment:process.env.GITHUB_ACTIONS==='true'?'fresh-github-windows-runner':'local-windows-isolated-profile',limits:'Installed-app launch/paint observation; interactive use, real providers and physical-device behavior are separate.'};
      report.pass=Object.values(external).every(n=>n===0)&&!cfg.update.autoCheck&&Object.values(ui.localTools).every(Boolean)&&ui.publicBanner&&ui.dashboardReady&&ui.queueTabs&&ui.title==='AI Hub Lite'&&errors.length===0&&cfg.hub.enabled===false&&cfg.share.enabled===false;
    } catch(error) {report={pass:false,error:error.message};}
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,JSON.stringify(report,null,2));
    app.exit(report.pass?0:1);
  },2000));
}
module.exports={attach,observeNode};
