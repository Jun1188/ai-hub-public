'use strict';
window.creationStudio=(()=>{
 let initializing;
 let editor,visual,doc,version=0,savedVersion=-1,saving=false,muted=false,timer,polling=false,job,aiRevision,lastFailure;
 const E=window.creationElements,V=window.creationVisualModel;
 // 문서 종류: web은 GrapesJS 캔버스, map·graph는 시각 편집기(creationVisual). 저장·리비전·변경안 규칙은 같다.
 const kind=()=>doc?.kind||'web',isVisual=()=>kind()!=='web';
 const KIND_NAME={web:'웹',map:'맵',graph:'그래프'};
 const status=t=>{if(!lastFailure)$('cs-status').textContent=t;};
 const action=fn=>async()=>{lastFailure=null;try{await fn();}catch(e){lastFailure=e.message;$('cs-status').textContent=e.message;toast(e.message,true);}};
 const dirty=()=>{if(muted)return;version++;status('변경됨 · 자동 저장 대기');clearTimeout(timer);timer=setTimeout(()=>save().catch(e=>status(e.message)),700);};
 async function library(){const list=await call(window.hub.studioList);$('cs-docs').innerHTML='<option value="">문서 선택</option>'+list.map(p=>'<option value="'+esc(p.id)+'">['+(KIND_NAME[p.kind]||'웹')+'] '+esc(p.name)+'</option>').join('');if(doc)$('cs-docs').value=doc.id;}
 async function save(){
  if(!doc||(isVisual()?!visual:!editor)||saving||version===savedVersion)return;
  saving=true;const at=version;
  try{
   let project,selection;
   if(isVisual()){project=visual.model();selection=visual.selection();}
   else{E.identify(editor);project=editor.getProjectData();selection=editor.getSelectedAll().map(E.id);}
   doc=await call(window.hub.studioSave,{id:doc.id,revision:doc.revision,name:$('cs-name').value,project,selection});
   savedVersion=at;status('저장됨 · r'+doc.revision);return doc;
  }finally{saving=false;if(savedVersion!==version&&savedVersion===at)timer=setTimeout(()=>save().catch(e=>status(e.message)),700);}
 }
 async function flush(){if(saving)throw Error('자동 저장을 마친 뒤 다시 시도하세요.');await save();if(version!==savedVersion)throw Error('아직 저장하지 못한 변경이 있습니다.');}
 function selection(){
  if(!editor)return;const list=editor.getSelectedAll();
  $('cs-selected').textContent=list.length?list.map(E.label).join('\n'):'캔버스에서 수정할 요소를 선택하세요. Shift를 누르면 여러 요소를 선택할 수 있습니다.';
  const parent=list[0]?.parent();$('cs-parent').disabled=!parent;
  dirty();
 }
 function showKind(k){
  $('cs-pane-web').dataset.docKind=k;$('cs-canvas').hidden=k!=='web';$('cs-visual').hidden=k==='web';
  $('cs-parent').disabled=k!=='web';if(k==='web')editor?.refresh();
 }
 function visualSelection(list){$('cs-selected').textContent=list.length?list.join('\n'):'캔버스에서 고칠 노드·연결·영역·오브젝트를 선택하세요. Shift를 누르면 여러 개를 선택할 수 있습니다.';}
 function ensureVisual(){
  if(!visual)visual=window.creationVisual.create($('cs-visual'),{onChange:dirty,onSelect:visualSelection,onError:e=>{status(e.message);toast(e.message,true);}});
  return visual;
 }
 async function load(p){
  const k=p.kind||'web';
  if(k==='web')await ensureGrapes();else ensureVisual();
  clearTimeout(timer);
  if(k!=='web'){
   doc=p;showKind(k);visual.load(p.project,p.selection||[]);$('cs-name').value=p.name;$('cs-docs').value=p.id;version++;savedVersion=version;
   visualSelection(visual.labels());proposals(p);status('문서 열림 · '+(k==='map'?'맵':'노드 그래프')+' · r'+p.revision);return;
  }
  showKind('web');
  muted=true;let missingIds=false;try{doc=p;editor.loadProjectData(p.project);missingIds=E.identify(editor);$('cs-name').value=p.name;$('cs-docs').value=p.id;version++;savedVersion=version;}
  finally{muted=false;}muted=true;try{if((p.selection||[]).length)editor.select(E.all(editor).filter(c=>p.selection.includes(E.id(c))));}finally{muted=false;}
  $('cs-selected').textContent=editor.getSelectedAll().map(E.label).join('\n')||'캔버스에서 수정할 요소를 선택하세요.';proposals(p);status('문서 열림 · r'+p.revision);if(missingIds)dirty();
 }
 async function switchDocument(id){
  await flush();if(!id)return;const p=await call(window.hub.studioRead,id);await load(p);
 }
 function proposals(p){
  const host=$('cs-proposals');host.innerHTML='';
  for(const proposal of p.proposals||[]){
   const row=document.createElement('article');row.className='cs-proposal';
   const title=document.createElement('strong');title.textContent=proposal.summary;row.append(title);
   const detail=document.createElement('pre');detail.textContent=proposal.operations.map(op=>op.op+' · '+op.target+'\n'+JSON.stringify(op.value??{parent:op.parent,index:op.index},null,2)).join('\n\n');row.append(detail);
   const apply=document.createElement('button');apply.textContent='이 변경안 적용';
   apply.addEventListener('click',action(async()=>{
    await flush();if(proposal.baseRevision!==doc.revision)throw Error('변경안을 받은 뒤 문서가 바뀌었습니다. 최신 요소로 다시 요청하세요.');
    if(isVisual())visual.apply(proposal);else{E.apply(editor,proposal);dirty();}await flush();
    await call(window.hub.studioDismiss,doc.id,proposal.id);await inbox();toast('선택 범위에 변경안을 적용했습니다.');
   }));
   const dismiss=document.createElement('button');dismiss.textContent='닫기';dismiss.addEventListener('click',action(async()=>{await call(window.hub.studioDismiss,doc.id,proposal.id);await inbox();}));
   row.append(apply,dismiss);host.append(row);
  }
 }
 async function inbox(){if(!doc)return;const id=doc.id,p=await call(window.hub.studioRead,id);if(doc?.id!==id)return;proposals(p);if(p.revision!==doc.revision)status('다른 편집이 저장되었습니다. 현재 문서를 내보낸 뒤 다시 여세요.');}
 let grapesLoading;
 function ensureGrapes(){return grapesLoading||(grapesLoading=initGrapes().catch(e=>{grapesLoading=null;throw e;}));}
 async function init(){
  if(doc){if(!isVisual())editor?.refresh();return;}
  const list=await call(window.hub.studioList);
  if(list.length)await load(await call(window.hub.studioRead,list[0].id));
  else await load(await call(window.hub.studioCreate,'새 웹 디자인',window.creationBlocks.starter,'web'));
  await library();
 }
 async function initGrapes(){
  if(!window.grapesjs)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='vendor/grapesjs/grapes.min.js';s.onload=resolve;s.onerror=()=>reject(Error('GrapesJS를 불러오지 못했습니다.'));document.head.append(s);});
  $('cs-canvas').hidden=false;// GrapesJS는 보이는 컨테이너에서 초기화해야 캔버스 크기를 맞춘다
  editor=window.grapesjs.init({container:'#cs-canvas',cssIcons:'vendor/font-awesome/css/font-awesome.min.css',height:'650px',storageManager:false,noticeOnUnload:false,telemetry:false,allowScripts:false,
   parser:{optionsHtml:{allowScripts:false,allowUnsafeAttr:false,allowUnsafeAttrValue:false}},
   deviceManager:{devices:[{id:'desktop',name:'Desktop',width:''},{id:'tablet',name:'Tablet',width:'768px',widthMedia:'992px'},{id:'mobile',name:'Mobile',width:'390px',widthMedia:'480px'}]},
   styleManager:{sectors:[{name:'레이아웃',open:true,properties:['display','position','width','min-width','max-width','height','padding','margin','gap','flex-direction','justify-content','align-items','flex-wrap']},{name:'글자·색상',properties:['font-family','font-size','font-weight','line-height','text-align','color','background-color','border','border-radius','opacity']}]}});
  window.creationBlocks.install(editor);
  editor.on('component:add',()=>{if(!muted){muted=true;try{E.identify(editor);}finally{muted=false;}dirty();}});
  editor.on('update',dirty);editor.on('component:selected component:deselected',selection);
  editor.on('canvas:frame:load:head',({window:frame})=>{
   const meta=frame.document.createElement('meta');meta.httpEquiv='Content-Security-Policy';meta.content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src data:; script-src 'none'; form-action 'none'; base-uri 'none'";frame.document.head.prepend(meta);
   frame.document.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault();});
  });
  $('cs-canvas').hidden=Boolean(doc)&&isVisual();editor.refresh();
 }
 $('cs-save').addEventListener('click',action(flush));$('cs-name').addEventListener('input',dirty);
 $('cs-docs').addEventListener('change',action(()=>switchDocument($('cs-docs').value)));
 $('cs-new').addEventListener('click',action(async()=>{
  await flush();const [k,preset]=$('cs-new-kind').value.split(':');
  const created=k==='web'?await call(window.hub.studioCreate,'새 웹 디자인',window.creationBlocks.starter,'web'):await call(window.hub.studioCreate,k==='map'?'새 맵':V.presetName(preset),V.starter(k,preset),k);
  await load(created);await library();if(k!=='web')visual.focus();
 }));
 $('cs-parent').addEventListener('click',()=>{if(isVisual())return;const p=editor?.getSelected()?.parent();if(p)editor.select(p);});
 $('cs-undo').addEventListener('click',()=>isVisual()?visual.undo():editor?.UndoManager.undo());$('cs-redo').addEventListener('click',()=>isVisual()?visual.redo():editor?.UndoManager.redo());
 $('cs-device').addEventListener('change',()=>editor?.setDevice($('cs-device').value));
 $('cs-preview').addEventListener('click',()=>{if(!editor)return;if(editor.Commands.isActive('preview'))editor.stopCommand('preview');else editor.runCommand('preview');});
 $('cs-import').addEventListener('click',action(async()=>{
  await flush();const file=await call(window.hub.studioImport,'document');if(!file)return;
  let project,k='web';if(file.ext==='json'){const parsed=JSON.parse(file.text);project=parsed.project||parsed;k=parsed.kind||project.kind||'web';if(k!=='web')project=V.normalize(project,k);}
  else{
   await ensureGrapes();const imported=E.fromHtml(file.text);muted=true;const before=editor.getProjectData();
   try{editor.setComponents(imported.html);editor.setStyle(imported.css);E.identify(editor);project=editor.getProjectData();}finally{editor.loadProjectData(before);muted=false;}
  }
  await load(await call(window.hub.studioCreate,file.name,project,k));await library();
 }));
 // 내보내기: JSON은 다시 편집할 원본, HTML은 정적 결과물(스크립트 없음), tmj는 Tiled 맵+팔레트 PNG, png는 현재 그림.
 for(const format of ['json','html','tmj','png'])$('cs-export-'+format).addEventListener('click',action(async()=>{
  if(!doc)return;const name=$('cs-name').value;
  if(format==='tmj'&&kind()!=='map')throw Error('Tiled 내보내기는 맵 문서에서만 할 수 있습니다.');
  if(format==='png'&&!isVisual())throw Error('PNG 내보내기는 맵·노드 그래프 문서에서 할 수 있습니다.');
  let input;
  if(format==='json')input={text:isVisual()?JSON.stringify({schemaVersion:1,name,kind:kind(),project:'__PROJECT__'},null,2).replace('"__PROJECT__"',()=>V.stringify(visual.model())):JSON.stringify({schemaVersion:1,name,kind:kind(),project:editor.getProjectData()},null,2)};
  else if(format==='html')input={text:isVisual()?visual.html(name):'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+editor.getCss()+'</style></head><body>'+editor.getHtml({jsInHtml:false})+'</body></html>'};
  else if(format==='tmj')input=await visual.tmj();
  else input={text:await visual.png()};
  const r=await call(window.hub.studioExport,{kind:format,name,...input});if(r?.saved)status(format.toUpperCase()+' 내보내기 완료'+(r.files?' · 팔레트 이미지 '+r.files[1]+' 함께 저장':''));
 }));

 $('cs-page-import').addEventListener('click',action(async()=>{
  await flush();$('cs-page-import').disabled=true;
  try{
   await ensureGrapes();const file=await call(window.hub.studioFetchPage,$('cs-page-url').value.trim()),imported=E.fromHtml(file.html,file.url),before=editor.getProjectData();let project;
   muted=true;try{editor.setComponents(imported.html);editor.setStyle(imported.css+'\n'+file.css);E.identify(editor);project=editor.getProjectData();}finally{editor.loadProjectData(before);muted=false;}
   await load(await call(window.hub.studioCreate,file.name,project,'web'));await library();status(file.notice);
  }finally{$('cs-page-import').disabled=false;}
 }));
 $('cs-image').addEventListener('click',action(async()=>{const asset=await call(window.hub.studioImport,'image');if(!asset)return;insertImage(asset.src,asset.name);}));
 function insertImage(src,name='이미지'){
  if(!editor||isVisual())throw Error('웹 페이지 문서를 먼저 여세요. 맵·노드 그래프에는 이미지를 넣을 수 없습니다.');
  const selected=editor.getSelected();
  editor.AssetManager.add({src,name});
  if(selected?.get('type')==='image')selected.set('src',src);
  else (selected||editor.getWrapper()).append({type:'image',src,attributes:{alt:name},style:{'max-width':'100%'}});
  dirty();
 }
 $('cs-ai-send').addEventListener('click',action(async()=>{
  if(job)throw Error('이전 AI 요청이 진행 중입니다.');await flush();
  const targets=isVisual()?visual.targets():editor.getSelectedAll().map(E.target);if(!targets.length)throw Error('수정할 요소를 선택하세요.');
  if(!$('cs-ai-consent').checked)throw Error('선택 요소의 글자·스타일·하위 요소를 보낼지 확인하세요.');
  const r=await call(window.hub.studioAiStart,{id:doc.id,revision:doc.revision,worker:$('cs-ai-worker').value,instruction:$('cs-instruction').value,device:$('cs-device').value.toLowerCase(),targets});
  job=r.id;aiRevision=doc.id;$('cs-ai-cancel').disabled=false;status('AI 변경안 작성 중 · 직접 편집할 수 있습니다.');
 }));
 $('cs-ai-cancel').addEventListener('click',action(async()=>{if(job)await call(window.hub.studioAiCancel,job);job=null;$('cs-ai-cancel').disabled=true;status('AI 요청 취소됨');}));
 $('cs-ai-context').addEventListener('click',action(async()=>{
  await flush();$('cs-context').value=JSON.stringify({documentId:doc.id,baseRevision:doc.revision,selection:doc.selection,kind:kind(),...(isVisual()?{}:{device:$('cs-device').value.toLowerCase()}),instruction:$('cs-instruction').value,targets:isVisual()?visual.targets():editor.getSelectedAll().map(E.target)},null,2);
 }));
 $('cs-reload').addEventListener('click',action(async()=>{if(version!==savedVersion&&!window.confirm('현재 편집을 JSON으로 내보냈는지 확인하세요. 저장되지 않은 편집을 버리고 최신 문서를 열까요?'))return;await load(await call(window.hub.studioRead,doc.id));}));
 $('cs-figma-show').addEventListener('click',action(async()=>{$('cs-figma-frame').src=await call(window.hub.studioFigma,$('cs-figma-url').value.trim());}));
 setInterval(async()=>{
  if(polling||!document.querySelector('#tab-creation.active'))return;polling=true;
  try{
   if(job){const r=await call(window.hub.studioAiPoll,job);if(r.state!=='running'){job=null;$('cs-ai-cancel').disabled=true;status(r.state==='succeeded'?'AI 변경안 도착 · 적용 전에 확인하세요.':(r.reason||r.state));if(aiRevision===doc?.id)await inbox();}}
   else await inbox();
  }catch(e){status(e.message);job=null;$('cs-ai-cancel').disabled=true;}finally{polling=false;}
 },3000);
 return{open:action(async()=>{if(!initializing)initializing=init().finally(()=>{initializing=null;});await initializing;}),insertImage};
})();
