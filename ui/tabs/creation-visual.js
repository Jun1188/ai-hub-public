'use strict';
// 리소스 제작실의 맵·노드 그래프 시각 편집기. 원본은 creationVisualModel의 JSON이고, 화면·HTML 결과물은 같은 SVG로 그린다.
// 캔버스·속성 패널·원본 JSON 중 어디서 고쳐도 같은 모델을 거쳐 즉시 다시 그린다. 저장·자동 저장은 creationStudio가 맡는다.
window.creationVisual=(()=>{
 const M=window.creationVisualModel;
 const TOOLS={map:[['select','선택·이동','V'],['paint','칠하기','B'],['erase','지우기','E'],['fill','채우기','G'],['area','영역','R'],['object','오브젝트','O']],graph:[['select','선택·연결','V'],['node','노드 추가','N']]};
 const parseProps=text=>{const out={};for(const line of String(text).split('\n')){const s=line.trim();if(!s)continue;const at=s.indexOf('=');if(at<1)throw Error('속성은 한 줄에 이름=값으로 적으세요: '+s.slice(0,40));const k=s.slice(0,at).trim(),v=s.slice(at+1).trim();out[k]=v==='true'?true:v==='false'?false:v!==''&&Number.isFinite(Number(v))?Number(v):v;}return out;};
 const propsText=p=>Object.entries(p||{}).map(([k,v])=>k+'='+v).join('\n');
 const nextId=(m,prefix)=>{const used=new Set([...M.entities(m).map(x=>x.id),...(m.palette||[]).map(x=>x.id),...(m.types||[]).map(x=>x.id)]);let i=1;while(used.has(prefix+i))i++;return prefix+i;};
 const clone=v=>JSON.parse(JSON.stringify(v));
 function create(root,hooks){
  const tools=root.querySelector('.cv-tools'),stage=root.querySelector('.cv-stage'),inspector=root.querySelector('.cv-inspector'),source=root.querySelector('.cv-json'),sourceError=root.querySelector('.cv-json-error');
  let model,selection=new Set(),tool='select',paint=1,layer,nodeType,zoom=1,past=[],future=[],drag,jsonTimer,frame;
  const kind=()=>model?.kind;
  function notify(){hooks.onChange?.();}
  function selectionChanged(keepInspector){hooks.onSelect?.(labels());if(!keepInspector)renderInspector();else{const h=inspector.querySelector('h3'),one=labels();if(h&&one.length===1)h.textContent=one[0];}}
  function labels(){const all=M.entities(model);return [...selection].map(id=>all.find(x=>x.id===id)).filter(Boolean).map(x=>M.label(model,x));}
  function syncSource(){if(document.activeElement!==source){source.value=M.stringify(model);sourceError.textContent='';}}
  // 확정 변경: 되돌리기 기록에 남기고 다시 그린 뒤 저장 대기로 알린다.
  function commit(next,{from='canvas',select,before}={}){
   const prev=before||JSON.stringify(model),normalized=M.normalize(next,kind());
   if(JSON.stringify(normalized)===prev){render();return;}
   past.push(prev);if(past.length>100)past.shift();future=[];model=normalized;
   if(select)selection=new Set(select);prune();render();if(from!=='json')syncSource();renderTools();selectionChanged(from==='inspector');notify();
  }
  function prune(){const ids=new Set(M.entities(model).map(x=>x.id));selection=new Set([...selection].filter(id=>ids.has(id)));}
  function render(){
   cancelAnimationFrame(frame);frame=0;
   stage.innerHTML=M.svg(model,{selected:selection});
   const svg=stage.querySelector('svg'),{w,h}=M.bounds(model);svg.style.width=Math.round(w*zoom)+'px';svg.style.height=Math.round(h*zoom)+'px';
   svg.classList.toggle('cv-tool-paint',['paint','erase','fill','area','object','node'].includes(tool));
  }
  const renderSoon=()=>{if(!frame)frame=requestAnimationFrame(render);};
  function point(e){const svg=stage.querySelector('svg'),r=svg.getBoundingClientRect(),{w,h}=M.bounds(model);return{x:(e.clientX-r.left)*w/r.width,y:(e.clientY-r.top)*h/r.height};}
  function cell(e){const p=point(e),t=model.tileSize;return{x:Math.min(model.width-1,Math.max(0,Math.floor(p.x/t))),y:Math.min(model.height-1,Math.max(0,Math.floor(p.y/t)))};}
  const currentLayer=()=>model.layers.find(l=>l.id===layer)||model.layers[0];
  function fill(m,l,x,y,value){
   const data=m.layers.find(v=>v.id===l).data,w=m.width,from=data[y*w+x];if(from===value)return;
   const stack=[[x,y]];while(stack.length){const [cx,cy]=stack.pop();if(cx<0||cy<0||cx>=w||cy>=m.height||data[cy*w+cx]!==from)continue;data[cy*w+cx]=value;stack.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);}
  }
  // ── 툴바: 도구, 맵 팔레트·레이어, 그래프 노드 종류, 확대
  function renderTools(){
   const k=kind();let h='<span class="cv-group" role="radiogroup" aria-label="도구">'+TOOLS[k].map(([id,name,key])=>'<button type="button" role="radio" data-tool="'+id+'" aria-checked="'+(tool===id)+'" title="'+name+' ('+key+')">'+name+'</button>').join('')+'</span>';
   if(k==='map'){
    if(!model.layers.some(l=>l.id===layer))layer=model.layers[0].id;if(paint>model.palette.length)paint=model.palette.length?1:0;
    h+='<label>레이어 <select data-cv="layer">'+model.layers.map(l=>'<option value="'+esc(l.id)+'"'+(l.id===layer?' selected':'')+'>'+esc(l.name)+(l.visible?'':' (숨김)')+'</option>').join('')+'</select></label>';
    h+='<span class="cv-group cv-palette" role="radiogroup" aria-label="타일 팔레트">'+model.palette.map((p,i)=>'<button type="button" role="radio" class="cv-swatch" data-paint="'+(i+1)+'" aria-checked="'+(paint===i+1)+'" title="'+(i+1)+' · '+esc(p.name)+'"><span style="background:'+p.color+'"></span>'+esc(p.name)+'</button>').join('')+'<button type="button" data-cv="add-tile" title="팔레트에 타일 종류 추가">+ 타일</button></span>';
    const cur=model.palette[paint-1];if(cur)h+='<label>타일 이름 <input data-cv="tile-name" value="'+esc(cur.name)+'" size="8"></label><label>색 <input type="color" data-cv="tile-color" value="'+cur.color+'"></label>';
   }else{
    if(!model.types.some(t=>t.id===nodeType))nodeType=model.types[0].id;const cur=model.types.find(t=>t.id===nodeType);
    h+='<label>새 노드 종류 <select data-cv="node-type">'+model.types.map(t=>'<option value="'+esc(t.id)+'"'+(t.id===nodeType?' selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label>';
    h+='<label>종류 이름 <input data-cv="type-name" value="'+esc(cur.name)+'" size="8"></label><label>색 <input type="color" data-cv="type-color" value="'+cur.color+'"></label><button type="button" data-cv="add-type">+ 종류</button>';
   }
   h+='<label>확대 <select data-cv="zoom">'+[0.5,0.75,1,1.5,2].map(z=>'<option value="'+z+'"'+(z===zoom?' selected':'')+'>'+z*100+'%</option>').join('')+'</select></label>';
   tools.innerHTML=h;
  }
  tools.addEventListener('click',e=>guard(()=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.tool){tool=b.dataset.tool;renderTools();render();return;}
   if(b.dataset.paint){paint=Number(b.dataset.paint);if(tool==='select'||tool==='erase')tool='paint';renderTools();render();return;}
   const m=clone(model);
   if(b.dataset.cv==='add-tile'){if(m.palette.length>=M.LIMIT.palette)throw Error('타일 종류는 '+M.LIMIT.palette+'개까지입니다.');const id=nextId(m,'tile');m.palette.push({id,name:'타일 '+(m.palette.length+1),color:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')});paint=m.palette.length;tool='paint';commit(m);}
   if(b.dataset.cv==='add-type'){if(m.types.length>=M.LIMIT.types)throw Error('노드 종류는 '+M.LIMIT.types+'개까지입니다.');const id=nextId(m,'type');m.types.push({id,name:'종류 '+(m.types.length+1),color:'#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0')});nodeType=id;commit(m);}
  }));
  tools.addEventListener('change',e=>guard(()=>{
   const c=e.target.dataset.cv,v=e.target.value,m=clone(model);
   if(c==='layer'){layer=v;return;}
   if(c==='zoom'){zoom=Number(v);render();return;}
   if(c==='node-type'){nodeType=v;renderTools();return;}
   if(c==='tile-name')m.palette[paint-1].name=v.trim()||m.palette[paint-1].id;
   if(c==='tile-color')m.palette[paint-1].color=v;
   if(c==='type-name'){const t=m.types.find(x=>x.id===nodeType);t.name=v.trim()||t.id;}
   if(c==='type-color')m.types.find(x=>x.id===nodeType).color=v;
   commit(m);
  }));
  // ── 캔버스 조작
  stage.addEventListener('pointerdown',e=>guard(()=>{
   if(e.button!==0||!model)return;stage.focus({preventScroll:true});
   const hit=e.target.closest('[data-id]'),id=hit?.dataset.id,before=JSON.stringify(model);
   if(kind()==='map'){
    const c=cell(e);
    if(tool==='paint'||tool==='erase'){const m=clone(model),l=currentLayer();m.layers.find(x=>x.id===l.id).data[c.y*m.width+c.x]=tool==='erase'?0:paint;model=m;renderSoon();drag={type:'paint',before,value:tool==='erase'?0:paint,layer:l.id,last:c};}
    else if(tool==='fill'){const m=clone(model);fill(m,currentLayer().id,c.x,c.y,paint);commit(m,{before});}
    else if(tool==='area')drag={type:'area',before,start:c,end:c};
    else if(tool==='object'){const m=clone(model),oid=nextId(m,'obj');m.objects.push({id:oid,type:'object',name:'오브젝트 '+(m.objects.length+1),x:c.x,y:c.y,color:'#f2f2f2',props:{}});tool='select';commit(m,{select:[oid]});renderTools();}
    else pick(e,id,before,c);
   }else{
    const p=point(e);
    if(e.target.dataset.port==='out'&&id){drag={type:'link',before,from:id,at:p};stage.setPointerCapture(e.pointerId);return;}
    if(tool==='node'&&!hit){addNode(p,before);return;}
    pick(e,id,before,p);
   }
   if(drag)stage.setPointerCapture(e.pointerId);
  }));
  function addNode(p,before){const m=clone(model),nid=nextId(m,'n');m.nodes.push({id:nid,type:nodeType||m.types[0].id,title:'새 노드',x:Math.max(0,Math.round(p.x-M.NODE_W/2)),y:Math.max(0,Math.round(p.y-M.NODE_H/2)),props:{}});commit(m,{select:[nid],before});}
  function pick(e,id,before,at){
   if(!id){if(!e.shiftKey&&selection.size){selection.clear();render();selectionChanged();notify();}return;}
   if(e.shiftKey){selection.has(id)?selection.delete(id):selection.add(id);}else if(!selection.has(id))selection=new Set([id]);
   render();selectionChanged();notify();
   const movable=[...selection].filter(s=>{const x=M.entities(model).find(v=>v.id===s);return x&&['area','object','node'].includes(x.entity);});
   if(movable.length)drag={type:'move',before,at,ids:movable,origin:clone(model),moved:false};
  }
  stage.addEventListener('pointermove',e=>{
   if(!drag)return;
   try{
    if(drag.type==='paint'){// 빠르게 끌어도 칸이 비지 않도록 직전 칸에서 현재 칸까지 이어 칠한다
     const c=cell(e),l=model.layers.find(x=>x.id===drag.layer),a=drag.last,n=Math.max(Math.abs(c.x-a.x),Math.abs(c.y-a.y));let changed=false;
     for(let k=1;k<=n;k++){const x=Math.round(a.x+(c.x-a.x)*k/n),y=Math.round(a.y+(c.y-a.y)*k/n),i=y*model.width+x;if(l.data[i]!==drag.value){l.data[i]=drag.value;changed=true;}}
     drag.last=c;if(changed)renderSoon();}
    else if(drag.type==='area'){drag.end=cell(e);render();const t=model.tileSize,x=Math.min(drag.start.x,drag.end.x),y=Math.min(drag.start.y,drag.end.y);stage.querySelector('svg').insertAdjacentHTML('beforeend','<rect class="cv-ghost" x="'+x*t+'" y="'+y*t+'" width="'+(Math.abs(drag.end.x-drag.start.x)+1)*t+'" height="'+(Math.abs(drag.end.y-drag.start.y)+1)*t+'"/>');}
    else if(drag.type==='link'){const p=point(e);render();stage.querySelector('svg').insertAdjacentHTML('beforeend','<line class="cv-ghost" x1="'+drag.at.x+'" y1="'+drag.at.y+'" x2="'+p.x+'" y2="'+p.y+'"/>');}
    else if(drag.type==='move'){
     const m=clone(drag.origin);
     if(kind()==='map'){const c=cell(e),dx=c.x-drag.at.x,dy=c.y-drag.at.y;if(!dx&&!dy&&!drag.moved)return;drag.moved=true;
      for(const o of [...m.areas,...m.objects])if(drag.ids.includes(o.id)){const mw=m.width-(o.w||1),mh=m.height-(o.h||1);o.x=Math.min(mw,Math.max(0,o.x+dx));o.y=Math.min(mh,Math.max(0,o.y+dy));}}
     else{const p=point(e),dx=p.x-drag.at.x,dy=p.y-drag.at.y;if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<4)return;drag.moved=true;
      for(const n of m.nodes)if(drag.ids.includes(n.id)){n.x=Math.max(0,Math.round(n.x+dx));n.y=Math.max(0,Math.round(n.y+dy));}}
     model=m;renderSoon();
    }
   }catch(err){fail(err);}
  });
  function finish(e){
   if(!drag)return;const d=drag;drag=null;
   guard(()=>{
    if(d.type==='paint'){const m=model;model=JSON.parse(d.before);commit(m,{before:d.before});}
    else if(d.type==='move'){if(d.moved){const m=model;model=JSON.parse(d.before);commit(m,{before:d.before});}}
    else if(d.type==='area'){const m=clone(model),aid=nextId(m,'area'),x=Math.min(d.start.x,d.end.x),y=Math.min(d.start.y,d.end.y);
     m.areas.push({id:aid,name:'영역 '+(m.areas.length+1),x,y,w:Math.abs(d.end.x-d.start.x)+1,h:Math.abs(d.end.y-d.start.y)+1,color:'#e0a040',props:{}});tool='select';commit(m,{select:[aid]});renderTools();}
    else if(d.type==='link'){
     const el=document.elementFromPoint(e.clientX,e.clientY)?.closest('.cv-node'),to=el?.dataset.id;
     if(!to){render();return;}
     const m=clone(model);if(m.edges.some(x=>x.from===d.from&&x.to===to)){render();return;}
     const eid=nextId(m,'e');m.edges.push({id:eid,from:d.from,to,label:''});commit(m,{select:[eid]});
    }
   });
  }
  stage.addEventListener('pointerup',finish);stage.addEventListener('pointercancel',finish);
  stage.addEventListener('dblclick',e=>guard(()=>{if(kind()==='graph'&&!e.target.closest('[data-id]'))addNode(point(e));}));
  stage.addEventListener('keydown',e=>guard(()=>{
   if(e.target!==stage)return;
   if((e.key==='Delete'||e.key==='Backspace')&&selection.size){e.preventDefault();remove();return;}
   if(e.key==='Escape'){selection.clear();render();selectionChanged();notify();return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return;}
   if(e.ctrlKey||e.metaKey||e.altKey)return;
   const t=TOOLS[kind()].find(x=>x[2]===e.key.toUpperCase());if(t){tool=t[0];renderTools();render();}
  }));
  function remove(){
   const m=clone(model),ids=selection;
   if(kind()==='map'){if([...ids].some(id=>m.layers.some(l=>l.id===id)))throw Error('레이어는 지울 수 없습니다.');m.areas=m.areas.filter(a=>!ids.has(a.id));m.objects=m.objects.filter(o=>!ids.has(o.id));}
   else{m.nodes=m.nodes.filter(n=>!ids.has(n.id));const live=new Set(m.nodes.map(n=>n.id));m.edges=m.edges.filter(x=>!ids.has(x.id)&&live.has(x.from)&&live.has(x.to));}
   commit(m,{select:[]});
  }
  // ── 속성 패널: 단일 선택은 필드, 여러 개는 삭제, 선택이 없으면 문서 설정
  const input=(f,label,value,type='text',extra='')=>'<label>'+label+'<input data-f="'+f+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  function renderInspector(){
   const all=M.entities(model),items=[...selection].map(id=>all.find(x=>x.id===id)).filter(Boolean);let h;
   if(!items.length){
    h=kind()==='map'?'<h3>맵 설정</h3><div class="cv-fields">'+input('width','가로 칸',model.width,'number','min="1" max="'+M.LIMIT.side+'"')+input('height','세로 칸',model.height,'number','min="1" max="'+M.LIMIT.side+'"')+input('tileSize','타일 크기(px)',model.tileSize,'number','min="'+M.LIMIT.tileMin+'" max="'+M.LIMIT.tileMax+'"')+'</div><button type="button" data-act="resize">크기 적용</button>'
     +'<h3>레이어</h3>'+model.layers.map(l=>'<label class="row"><input type="checkbox" data-layer-visible="'+esc(l.id)+'"'+(l.visible?' checked':'')+'>'+esc(l.name)+'</label>').join('')+'<button type="button" data-act="add-layer">레이어 추가</button>'
     +'<p class="hint">칠하기(B)로 끌며 칠하고, 영역(R)은 끌어서 만들고, 오브젝트(O)는 눌러 놓습니다. 선택(V)에서 끌어 옮기고 Delete로 지웁니다.</p>'
     :'<h3>노드 그래프</h3><p class="hint">빈 곳을 두 번 누르거나 노드 추가(N)로 노드를 만듭니다. 노드 오른쪽 점을 끌어 다른 노드에 놓으면 연결됩니다. Shift로 여러 개를 고르고 Delete로 지웁니다.</p><p>노드 '+model.nodes.length+' · 연결 '+model.edges.length+'</p>';
   }else if(items.length>1)h='<h3>'+items.length+'개 선택</h3><button type="button" data-act="remove">선택 삭제</button>';
   else{
    const {entity,item:v}=items[0];h='<h3>'+esc(M.label(model,items[0]))+'</h3><div class="cv-fields">';
    if(entity==='node')h+='<label>종류<select data-f="type">'+model.types.map(t=>'<option value="'+esc(t.id)+'"'+(t.id===v.type?' selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label>'+input('title','제목',v.title)+input('x','x',v.x,'number')+input('y','y',v.y,'number')+input('color','색(비우면 종류 색)',v.color||'','text','placeholder="#rrggbb"');
    if(entity==='edge')h+=input('label','라벨',v.label)+'<p class="hint">'+esc(v.from)+' → '+esc(v.to)+'</p>';
    if(entity==='area')h+=input('name','이름',v.name)+input('x','x',v.x,'number')+input('y','y',v.y,'number')+input('w','너비',v.w,'number')+input('h','높이',v.h,'number')+input('color','색',v.color,'color');
    if(entity==='object')h+=input('name','이름',v.name)+input('type','종류',v.type)+input('x','x',v.x,'number')+input('y','y',v.y,'number')+input('color','색',v.color,'color');
    if(entity==='layer')h+=input('name','이름',v.name);
    h+='</div>';
    if(v.props)h+='<label>속성 (한 줄에 이름=값)<textarea data-f="props" rows="4" spellcheck="false">'+esc(propsText(v.props))+'</textarea></label>';
    h+='<button type="button" data-act="remove">삭제</button>';
   }
   inspector.innerHTML=h;
  }
  inspector.addEventListener('change',e=>guard(()=>{
   const f=e.target.dataset.f,m=clone(model);
   if(e.target.dataset.layerVisible){m.layers.find(l=>l.id===e.target.dataset.layerVisible).visible=e.target.checked;commit(m);return;}
   if(!f||selection.size!==1||e.target.closest('[data-f="width"],[data-f="height"],[data-f="tileSize"]'))return;
   const id=[...selection][0],item=M.entities(m).find(x=>x.id===id).item,raw=e.target.value;
   if(f==='props')item.props=parseProps(raw);
   else if(f==='color'&&raw==='')delete item.color;
   else item[f]=e.target.type==='number'?Number(raw):raw;
   commit(m,{from:'inspector'});
  }));
  inspector.addEventListener('click',e=>guard(()=>{
   const act=e.target.closest('[data-act]')?.dataset.act;if(!act)return;
   if(act==='remove')return remove();
   const m=clone(model);
   if(act==='add-layer'){if(m.layers.length>=M.LIMIT.layers)throw Error('레이어는 '+M.LIMIT.layers+'개까지입니다.');const id=nextId(m,'layer');m.layers.push({id,name:'레이어 '+(m.layers.length+1),visible:true,data:Array(m.width*m.height).fill(0)});layer=id;commit(m);}
   if(act==='resize'){
    const val=f=>Number(inspector.querySelector('[data-f="'+f+'"]').value),w=val('width'),h=val('height');m.tileSize=val('tileSize');
    for(const l of m.layers){const d=Array(w*h).fill(0);for(let y=0;y<Math.min(h,m.height);y++)for(let x=0;x<Math.min(w,m.width);x++)d[y*w+x]=l.data[y*m.width+x];l.data=d;}
    const lost=m.objects.filter(o=>o.x>=w||o.y>=h).length+m.areas.filter(a=>a.x>=w||a.y>=h).length;
    m.objects=m.objects.filter(o=>o.x<w&&o.y<h);m.areas=m.areas.filter(a=>a.x<w&&a.y<h).map(a=>({...a,w:Math.min(a.w,w-a.x),h:Math.min(a.h,h-a.y)}));m.width=w;m.height=h;
    if(lost&&!window.confirm('맵 밖으로 나가는 영역·오브젝트 '+lost+'개를 지웁니다. 계속할까요? (실행 취소로 되돌릴 수 있습니다)'))return;
    commit(m);
   }
  }));
  // ── 원본 JSON: 올바른 JSON이면 바로 반영하고, 틀리면 이유만 보여 준다(모델은 그대로).
  source.addEventListener('input',()=>{clearTimeout(jsonTimer);jsonTimer=setTimeout(()=>{
   try{const next=JSON.parse(source.value);commit(next,{from:'json'});sourceError.textContent='반영됨';}
   catch(err){sourceError.textContent='반영 안 됨: '+err.message;}
  },250);});
  source.addEventListener('blur',()=>{if(!sourceError.textContent.startsWith('반영 안 됨'))syncSource();});
  function fail(err){hooks.onError?.(err);}
  function guard(fn){try{return fn();}catch(err){fail(err);}}
  function undo(){if(!past.length)return;future.push(JSON.stringify(model));model=JSON.parse(past.pop());prune();render();syncSource();renderTools();selectionChanged();notify();}
  function redo(){if(!future.length)return;past.push(JSON.stringify(model));model=JSON.parse(future.pop());prune();render();syncSource();renderTools();selectionChanged();notify();}
  async function png(svgText,maxSide=8192){
   const {w,h}=M.bounds(model),k=svgText?1:Math.min(1,maxSide/Math.max(w,h));
   const text=svgText||M.svg(model,{grid:kind()==='map'});const bytes=new TextEncoder().encode(text);let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
   const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('PNG로 그리지 못했습니다.'));img.src='data:image/svg+xml;base64,'+btoa(bin);});
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*k));canvas.height=Math.max(1,Math.round(img.height*k));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
   return canvas.toDataURL('image/png').split(',')[1];
  }
  return{
   load(project,ids=[]){model=M.normalize(project);selection=new Set(ids);prune();past=[];future=[];tool='select';render();syncSource();renderTools();renderInspector();},
   model:()=>clone(model),selection:()=>[...selection],labels,undo,redo,
   apply(proposal){commit(M.apply(model,proposal,proposal.scope||[]),{from:'proposal'});},
   targets:()=>M.selected(model,[...selection]),
   html:name=>M.html(model,name),
   png:()=>png(),
   async tmj(){return{text:JSON.stringify(M.tmj(model),null,2),paletteBase64:await png(M.paletteSvg(model))};},
   focus:()=>stage.focus({preventScroll:true})
  };
 }
 return{create};
})();
