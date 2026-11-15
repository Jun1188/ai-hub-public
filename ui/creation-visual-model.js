// 리소스 제작실 시각 문서(맵·노드 그래프)의 원본 JSON 모델. 렌더러(window.creationVisualModel)와
// 메인 프로세스 저장소(require)가 같은 검증·변경안 적용·출력 코드를 쓴다. DOM·Node API를 쓰지 않는다.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.creationVisualModel=api;})(this,function(){
'use strict';
const KINDS=['map','graph'];
const ID=/^[a-zA-Z][\w-]{0,63}$/,COLOR=/^#[0-9a-f]{6}$/i,PROP_KEY=/^[a-zA-Z_][\w.-]{0,39}$/;
const BAD=new Set(['__proto__','prototype','constructor']);
const LIMIT={side:128,tileMin:8,tileMax:128,palette:64,layers:8,areas:200,objects:1000,nodes:500,edges:2000,types:24,props:40,cells:4096,ops:80};
const NODE_W=184,NODE_H=60;
const fail=m=>{throw Error(m);};
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const int=(v,min,max,label)=>Number.isInteger(v)&&v>=min&&v<=max?v:fail(label+'은(는) '+min+'–'+max+' 정수여야 합니다.');
const num=(v,min,max,label)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?Math.round(v*100)/100:fail(label+'은(는) '+min+'–'+max+' 숫자여야 합니다.');
const text=(v,max,label,fallback='')=>v===undefined?fallback:typeof v==='string'&&v.length<=max?v:fail(label+'은(는) '+max+'자 이하 글자여야 합니다.');
const id=(v,label='ID')=>typeof v==='string'&&ID.test(v)&&!BAD.has(v)?v:fail(label+'는 영문으로 시작하는 64자 이하 영문·숫자·_-여야 합니다: '+String(v).slice(0,40));
const color=(v,fallback)=>v===undefined&&fallback?fallback:typeof v==='string'&&COLOR.test(v)?v.toLowerCase():fail('색상은 #rrggbb 형식이어야 합니다.');
function props(v){
 if(v===undefined)return{};if(!obj(v))fail('속성(props)은 키-값 객체여야 합니다.');
 const keys=Object.keys(v);if(keys.length>LIMIT.props)fail('속성은 '+LIMIT.props+'개 이하여야 합니다.');
 const out={};for(const k of keys){
  if(!PROP_KEY.test(k)||BAD.has(k))fail('속성 이름을 확인하세요: '+k.slice(0,40));
  const x=v[k];if(!(typeof x==='string'&&x.length<=2000||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x)))fail('속성 값은 글자·숫자·참거짓이어야 합니다: '+k);
  out[k]=x;
 }
 return out;
}
function unique(list,label){const seen=new Set();for(const x of list){if(seen.has(x.id))fail(label+' ID가 겹칩니다: '+x.id);seen.add(x.id);}return seen;}
function list(v,max,label){if(v===undefined)return[];if(!Array.isArray(v)||v.length>max)fail(label+'은(는) '+max+'개 이하 배열이어야 합니다.');return v;}

function normalizeMap(m){
 const width=int(m.width,1,LIMIT.side,'가로 칸 수'),height=int(m.height,1,LIMIT.side,'세로 칸 수'),tileSize=int(m.tileSize,LIMIT.tileMin,LIMIT.tileMax,'타일 크기');
 const palette=list(m.palette,LIMIT.palette,'타일 팔레트').map(t=>obj(t)?{id:id(t.id,'타일 ID'),name:text(t.name,60,'타일 이름',t.id),color:color(t.color)}:fail('타일 정의가 잘못되었습니다.'));
 unique(palette,'타일');
 const layers=list(m.layers,LIMIT.layers,'레이어').map(l=>{
  if(!obj(l))fail('레이어 정의가 잘못되었습니다.');
  if(!Array.isArray(l.data)||l.data.length!==width*height)fail('레이어 '+String(l.id).slice(0,40)+'의 data는 가로×세로('+width*height+')개여야 합니다.');
  return{id:id(l.id,'레이어 ID'),name:text(l.name,60,'레이어 이름',l.id),visible:l.visible!==false,data:l.data.map(x=>int(x,0,palette.length,'타일 번호'))};
 });
 if(!layers.length)fail('레이어가 하나 이상 필요합니다.');
 const areas=list(m.areas,LIMIT.areas,'영역').map(a=>{
  if(!obj(a))fail('영역 정의가 잘못되었습니다.');
  const x=int(a.x,0,width-1,'영역 x'),y=int(a.y,0,height-1,'영역 y');
  return{id:id(a.id,'영역 ID'),name:text(a.name,80,'영역 이름',a.id),x,y,w:int(a.w,1,width-x,'영역 너비'),h:int(a.h,1,height-y,'영역 높이'),color:color(a.color,'#e0a040'),props:props(a.props)};
 });
 const objects=list(m.objects,LIMIT.objects,'오브젝트').map(o=>obj(o)?{id:id(o.id,'오브젝트 ID'),type:text(o.type,40,'오브젝트 종류','object'),name:text(o.name,80,'오브젝트 이름',o.id),x:int(o.x,0,width-1,'오브젝트 x'),y:int(o.y,0,height-1,'오브젝트 y'),color:color(o.color,'#f2f2f2'),props:props(o.props)}:fail('오브젝트 정의가 잘못되었습니다.'));
 unique([...layers,...areas,...objects],'레이어·영역·오브젝트');
 return{kind:'map',width,height,tileSize,palette,layers,areas,objects};
}
function normalizeGraph(g){
 const types=list(g.types,LIMIT.types,'노드 종류').map(t=>obj(t)?{id:id(t.id,'노드 종류 ID'),name:text(t.name,40,'노드 종류 이름',t.id),color:color(t.color)}:fail('노드 종류 정의가 잘못되었습니다.'));
 if(!types.length)fail('노드 종류가 하나 이상 필요합니다.');
 const typeIds=unique(types,'노드 종류');
 const nodes=list(g.nodes,LIMIT.nodes,'노드').map(n=>{
  if(!obj(n))fail('노드 정의가 잘못되었습니다.');
  if(!typeIds.has(n.type))fail('노드 '+String(n.id).slice(0,40)+'의 종류가 types에 없습니다: '+String(n.type).slice(0,40));
  return{id:id(n.id,'노드 ID'),type:n.type,title:text(n.title,120,'노드 제목',n.id),x:num(n.x,0,20000,'노드 x'),y:num(n.y,0,20000,'노드 y'),...(n.color===undefined?{}:{color:color(n.color)}),props:props(n.props)};
 });
 const nodeIds=unique(nodes,'노드');
 const edges=list(g.edges,LIMIT.edges,'연결').map(e=>{
  if(!obj(e))fail('연결 정의가 잘못되었습니다.');
  if(!nodeIds.has(e.from)||!nodeIds.has(e.to))fail('연결 '+String(e.id).slice(0,40)+'의 시작·끝 노드가 없습니다.');
  return{id:id(e.id,'연결 ID'),from:e.from,to:e.to,label:text(e.label,80,'연결 라벨')};
 });
 unique([...nodes,...edges],'노드·연결');
 return{kind:'graph',preset:['dialogue','quest','skill','custom'].includes(g.preset)?g.preset:'custom',types,nodes,edges};
}
function normalize(input,kind){
 if(!obj(input))fail('시각 문서 JSON 객체가 필요합니다.');
 const k=kind||input.kind;if(!KINDS.includes(k))fail('문서 종류는 map 또는 graph여야 합니다.');
 if(input.kind!==undefined&&input.kind!==k)fail('문서 종류('+String(input.kind).slice(0,20)+')를 바꿀 수 없습니다.');
 return k==='map'?normalizeMap(input):normalizeGraph(input);
}

const grid=(w,h,fill=0)=>Array(w*h).fill(fill);
const PRESETS={
 dialogue:{name:'대화 트리',types:[['line','대사','#5b8def'],['choice','선택지','#e0a040'],['end','끝','#9a6fd6']],
  nodes:[['start','line','안녕, 여행자.',40,60,{speaker:'NPC'}],['ask','choice','도와줄래?',300,20,{}],['refuse','choice','지금은 바빠.',300,130,{}],['thanks','line','고마워!',560,20,{speaker:'NPC'}],['bye','end','대화 종료',560,130,{}]],
  edges:[['start','ask','수락'],['start','refuse','거절'],['ask','thanks',''],['refuse','bye','']]},
 quest:{name:'퀘스트 흐름',types:[['start','시작','#4caf50'],['objective','목표','#5b8def'],['reward','보상','#e0a040']],
  nodes:[['q-start','start','마을 촌장과 대화',40,80,{}],['q-kill','objective','늑대 5마리 처치',300,30,{count:5}],['q-herb','objective','약초 3개 수집',300,140,{count:3}],['q-reward','reward','금화 100',560,80,{gold:100}]],
  edges:[['q-start','q-kill',''],['q-start','q-herb',''],['q-kill','q-reward','완료'],['q-herb','q-reward','완료']]},
 skill:{name:'스킬 트리',types:[['skill','스킬','#5b8def'],['passive','패시브','#4caf50'],['ultimate','궁극기','#d65f5f']],
  nodes:[['s-strike','skill','강타',40,80,{cost:1}],['s-guard','passive','방어 숙련',300,20,{cost:1}],['s-combo','skill','연속 베기',300,140,{cost:2}],['s-ult','ultimate','폭풍 칼날',560,80,{cost:3}]],
  edges:[['s-strike','s-guard',''],['s-strike','s-combo',''],['s-combo','s-ult','레벨 10']]},
 custom:{name:'노드 그래프',types:[['node','노드','#5b8def']],nodes:[['n1','node','시작',60,80,{}],['n2','node','다음',320,80,{}]],edges:[['n1','n2','']]}
};
function starter(kind,preset='custom'){
 if(kind==='map'){
  const w=16,h=12,ground=grid(w,h,1),deco=grid(w,h,0);
  for(let x=0;x<w;x++){ground[x]=3;ground[(h-1)*w+x]=3;}for(let y=0;y<h;y++){ground[y*w]=3;ground[y*w+w-1]=3;}
  for(let x=5;x<11;x++)ground[6*w+x]=2;
  return normalize({kind:'map',width:w,height:h,tileSize:32,palette:[{id:'grass',name:'풀',color:'#5f9e4f'},{id:'water',name:'물',color:'#3f7fbf'},{id:'wall',name:'벽',color:'#5a5148'}],
   layers:[{id:'ground',name:'지면',data:ground},{id:'decor',name:'장식',data:deco}],
   areas:[{id:'spawn',name:'시작 지점',x:1,y:1,w:4,h:3,color:'#e0a040'}],
   objects:[{id:'player',type:'spawn',name:'플레이어',x:2,y:2,color:'#ffffff'},{id:'chest',type:'item',name:'보물상자',x:12,y:3,color:'#f2c14e',props:{loot:'gold'}}]});
 }
 const p=PRESETS[preset]||PRESETS.custom;
 return normalize({kind:'graph',preset:PRESETS[preset]?preset:'custom',types:p.types.map(([id,name,color])=>({id,name,color})),
  nodes:p.nodes.map(([id,type,title,x,y,props])=>({id,type,title,x,y,props})),edges:p.edges.map(([from,to,label],i)=>({id:'e'+(i+1),from,to,label}))});
}
const presetName=preset=>(PRESETS[preset]||PRESETS.custom).name;

// 시각 문서의 개체 목록: [{id, entity, item}]. 선택·AI 대상·검사에 공통으로 쓴다.
function entities(m){
 return m.kind==='map'?[...m.layers.map(item=>({id:item.id,entity:'layer',item})),...m.areas.map(item=>({id:item.id,entity:'area',item})),...m.objects.map(item=>({id:item.id,entity:'object',item}))]
  :[...m.nodes.map(item=>({id:item.id,entity:'node',item})),...m.edges.map(item=>({id:item.id,entity:'edge',item}))];
}
// 선택 범위: 선택한 개체와, 그래프에서는 선택한 노드에 붙은 연결.
function scope(m,selection){
 const s=new Set(selection||[]);
 if(m.kind==='graph')for(const e of m.edges)if(s.has(e.from)||s.has(e.to))s.add(e.id);
 const exists=new Set(entities(m).map(x=>x.id));return new Set([...s].filter(x=>exists.has(x)));
}
function selected(m,selection){const s=scope(m,selection);return entities(m).filter(x=>s.has(x.id)).map(x=>({id:x.id,entity:x.entity,value:x.item}));}

const FIELDS={node:['type','title','x','y','color','props'],edge:['label','from','to'],area:['name','x','y','w','h','color','props'],object:['type','name','x','y','color','props'],layer:['name','visible']};
const ENTITY_KEYS={map:['area','object'],graph:['node','edge']};
function proposal(input){
 if(!obj(input))fail('변경안 객체가 필요합니다.');
 if(typeof input.summary!=='string'||!input.summary.trim()||input.summary.length>2000||!Array.isArray(input.operations)||!input.operations.length||input.operations.length>LIMIT.ops)fail('변경 설명과 1–'+LIMIT.ops+'개 변경이 필요합니다.');
 const operations=input.operations.map(op=>{
  if(!obj(op)||!['set','add','remove','tiles'].includes(op.op))fail('시각 문서 변경은 set·add·remove·tiles만 허용합니다.');
  const target=id(op.target,'대상 ID');
  if(op.op==='remove')return{op:'remove',target};
  if(!obj(op.value))fail(op.op+' 변경에는 value 객체가 필요합니다.');
  if(op.op==='tiles'){const cells=list(op.value.cells,LIMIT.cells,'타일 칸');if(!cells.length)fail('바꿀 타일 칸이 필요합니다.');
   return{op:'tiles',target,value:{layer:id(op.value.layer,'레이어 ID'),cells:cells.map(c=>Array.isArray(c)&&c.length===3?c.map(v=>int(v,0,LIMIT.side*LIMIT.side,'타일 칸 값')):fail('타일 칸은 [x, y, 타일 번호]여야 합니다.'))}};}
  for(const k of Object.keys(op.value))if(BAD.has(k)||k==='id'||!(op.op==='add'&&k==='entity')&&!Object.values(FIELDS).some(f=>f.includes(k)))fail('바꿀 수 없는 필드입니다: '+k.slice(0,40));
  return{op:op.op,target,value:JSON.parse(JSON.stringify(op.value))};
 });
 return{summary:input.summary,operations};
}
// 변경안을 복사본에 적용하고 다시 검증한다. 선택 범위 밖의 수정·ID 변경은 거절한다(저장소의 사전 검사와 화면 적용이 같은 함수를 쓴다).
function apply(model,input,selection){
 const m=normalize(JSON.parse(JSON.stringify(model))),p=proposal(input),allowed=scope(m,selection);
 if(!allowed.size)fail('사용자가 선택한 개체가 없습니다. 캔버스에서 고친 범위를 먼저 선택하세요.');
 const added=new Set();
 const find=t=>entities(m).find(x=>x.id===t);
 const inScope=t=>allowed.has(t)||added.has(t);
 for(const op of p.operations){
  if(op.op==='add'){
   const entity=op.value.entity;if(!ENTITY_KEYS[m.kind].includes(entity))fail(m.kind+' 문서에 추가할 수 없는 개체입니다: '+String(entity).slice(0,20));
   if(find(op.target))fail('이미 있는 ID입니다: '+op.target);
   const {entity:_e,...fields}=op.value;const item={...fields,id:op.target};
   if(entity==='edge'&&!(inScope(item.from)||inScope(item.to)))fail('새 연결은 선택한 노드나 이번 변경안에서 추가한 노드에 닿아야 합니다.');
   m[entity==='area'?'areas':entity==='object'?'objects':entity+'s'].push(item);added.add(op.target);continue;
  }
  const hit=find(op.target);if(!hit)fail('대상이 없습니다: '+op.target);
  if(!inScope(op.target))fail('선택 범위 밖의 변경입니다: '+op.target);
  if(op.op==='remove'){
   if(hit.entity==='layer')fail('레이어는 AI 변경안으로 지울 수 없습니다.');
   const key=hit.entity==='area'?'areas':hit.entity==='object'?'objects':hit.entity+'s';m[key]=m[key].filter(x=>x.id!==op.target);
   if(hit.entity==='node')m.edges=m.edges.filter(e=>e.from!==op.target&&e.to!==op.target);
  }else if(op.op==='set'){
   for(const k of Object.keys(op.value))if(!FIELDS[hit.entity].includes(k))fail(hit.entity+'에서 바꿀 수 없는 필드입니다: '+k);
   if(hit.entity==='edge'&&(op.value.from!==undefined&&!inScope(op.value.from)&&op.value.from!==hit.item.from||op.value.to!==undefined&&!inScope(op.value.to)&&op.value.to!==hit.item.to))fail('연결을 선택 범위 밖 노드로 옮길 수 없습니다.');
   Object.assign(hit.item,op.value);
  }else if(op.op==='tiles'){
   if(hit.entity!=='area')fail('타일 변경의 대상은 선택한 영역이어야 합니다.');
   const layer=m.layers.find(l=>l.id===op.value.layer);if(!layer)fail('레이어가 없습니다: '+op.value.layer);
   const a=hit.item;
   for(const [x,y,t]of op.value.cells){
    if(x<a.x||y<a.y||x>=a.x+a.w||y>=a.y+a.h)fail('선택한 영역 밖의 타일입니다: '+x+','+y);
    if(t>m.palette.length)fail('팔레트에 없는 타일 번호입니다: '+t);
    layer.data[y*m.width+x]=t;
   }
  }
 }
 return normalize(m);
}

const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function nodeColor(g,n){return n.color||(g.types.find(t=>t.id===n.type)||{}).color||'#5b8def';}
function edgePath(a,b){
 const x1=a.x+NODE_W,y1=a.y+NODE_H/2,x2=b.x,y2=b.y+NODE_H/2;
 if(a===b)return 'M'+x1+','+y1+' C'+(x1+60)+','+(y1-70)+' '+(x2-60)+','+(y2-70)+' '+x2+','+y2;
 const dx=Math.max(50,Math.abs(x2-x1)/2);return 'M'+x1+','+y1+' C'+(x1+dx)+','+y1+' '+(x2-dx)+','+y2+' '+x2+','+y2;
}
const bounds=m=>m.kind==='map'?{w:m.width*m.tileSize,h:m.height*m.tileSize}:{w:Math.max(640,...m.nodes.map(n=>n.x+NODE_W+40)),h:Math.max(360,...m.nodes.map(n=>n.y+NODE_H+60))};
// 화면과 내보내기에 같은 SVG를 쓴다. opts.selected: Set, opts.grid: 격자 표시, opts.hidden: 숨긴 레이어 무시 여부.
function svg(m,opts={}){
 const sel=opts.selected||new Set(),{w,h}=bounds(m),out=[];
 out.push('<svg xmlns="http://www.w3.org/2000/svg" class="cv-svg" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" role="img" aria-label="'+(m.kind==='map'?'맵 디자인':'노드 그래프')+'">');
 if(m.kind==='map'){
  const t=m.tileSize;out.push('<rect width="'+w+'" height="'+h+'" fill="#1d2120"/>');
  for(const layer of m.layers){if(!layer.visible)continue;out.push('<g data-layer="'+xml(layer.id)+'">');
   for(let y=0;y<m.height;y++)for(let x=0;x<m.width;){const v=layer.data[y*m.width+x];let run=1;while(x+run<m.width&&layer.data[y*m.width+x+run]===v)run++;
    if(v)out.push('<rect x="'+x*t+'" y="'+y*t+'" width="'+run*t+'" height="'+t+'" fill="'+m.palette[v-1].color+'"/>');x+=run;}
   out.push('</g>');}
  if(opts.grid!==false){out.push('<g class="cv-grid" stroke="#000" stroke-opacity=".18" stroke-width="1">');for(let x=1;x<m.width;x++)out.push('<line x1="'+x*t+'" y1="0" x2="'+x*t+'" y2="'+h+'"/>');for(let y=1;y<m.height;y++)out.push('<line x1="0" y1="'+y*t+'" x2="'+w+'" y2="'+y*t+'"/>');out.push('</g>');}
  for(const a of m.areas)out.push('<g data-id="'+xml(a.id)+'" class="cv-area'+(sel.has(a.id)?' cv-sel':'')+'"><rect x="'+(a.x*t+1)+'" y="'+(a.y*t+1)+'" width="'+(a.w*t-2)+'" height="'+(a.h*t-2)+'" fill="'+a.color+'" fill-opacity=".22" stroke="'+(sel.has(a.id)?'#ffffff':a.color)+'" stroke-width="'+(sel.has(a.id)?3:2)+'" stroke-dasharray="6 4"/><text x="'+(a.x*t+6)+'" y="'+(a.y*t+16)+'" font-size="12" fill="#ffffff" font-family="sans-serif">'+xml(a.name)+'</text></g>');
  for(const o of m.objects){const cx=o.x*t+t/2,cy=o.y*t+t/2;out.push('<g data-id="'+xml(o.id)+'" class="cv-object'+(sel.has(o.id)?' cv-sel':'')+'"><circle cx="'+cx+'" cy="'+cy+'" r="'+Math.max(4,t*0.32)+'" fill="'+o.color+'" stroke="'+(sel.has(o.id)?'#ffcc33':'#111')+'" stroke-width="'+(sel.has(o.id)?3:1.5)+'"/><text x="'+cx+'" y="'+(cy+t*0.32+12)+'" font-size="11" text-anchor="middle" fill="#ffffff" stroke="#000" stroke-width="3" paint-order="stroke" font-family="sans-serif">'+xml(o.name)+'</text></g>');}
 }else{
  const byId=new Map(m.nodes.map(n=>[n.id,n]));out.push('<rect width="'+w+'" height="'+h+'" fill="#1d2120"/><defs><marker id="cv-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#c9d1cc"/></marker></defs>');
  for(const e of m.edges){const a=byId.get(e.from),b=byId.get(e.to),d=edgePath(a,b),s=sel.has(e.id);
   out.push('<g data-id="'+xml(e.id)+'" class="cv-edge'+(s?' cv-sel':'')+'"><path d="'+d+'" fill="none" stroke="transparent" stroke-width="12"/><path d="'+d+'" fill="none" stroke="'+(s?'#ffcc33':'#c9d1cc')+'" stroke-width="'+(s?3:2)+'" marker-end="url(#cv-arrow)"/>'+(e.label?'<text x="'+((a.x+NODE_W+b.x)/2)+'" y="'+((a.y+b.y)/2+NODE_H/2-6)+'" font-size="11" text-anchor="middle" fill="#e9eee9" stroke="#1d2120" stroke-width="4" paint-order="stroke" font-family="sans-serif">'+xml(e.label)+'</text>':'')+'</g>');}
  for(const n of m.nodes){const c=nodeColor(m,n),s=sel.has(n.id),type=(m.types.find(t=>t.id===n.type)||{}).name||n.type,count=Object.keys(n.props).length;
   out.push('<g data-id="'+xml(n.id)+'" class="cv-node'+(s?' cv-sel':'')+'" transform="translate('+n.x+','+n.y+')"><rect width="'+NODE_W+'" height="'+NODE_H+'" rx="8" fill="#2a302e" stroke="'+(s?'#ffcc33':c)+'" stroke-width="'+(s?3:2)+'"/><rect width="6" height="'+NODE_H+'" rx="3" fill="'+c+'"/>'
    +'<text x="16" y="23" font-size="13" font-weight="600" fill="#ffffff" font-family="sans-serif">'+xml(n.title.length>22?n.title.slice(0,21)+'…':n.title)+'</text><text x="16" y="44" font-size="11" fill="#b9c2bd" font-family="sans-serif">'+xml(type)+(count?' · 속성 '+count:'')+'</text>'
    +'<circle data-port="out" cx="'+NODE_W+'" cy="'+NODE_H/2+'" r="7" fill="'+c+'" stroke="#1d2120" stroke-width="2"/><circle cx="0" cy="'+NODE_H/2+'" r="4" fill="#c9d1cc"/></g>');}
 }
 out.push('</svg>');return out.join('');
}
function legend(m){
 const rows=m.kind==='map'?m.palette.map((p,i)=>[p.color,(i+1)+' · '+p.name]):m.types.map(t=>[t.color,t.name]);
 return '<ul class="legend">'+rows.map(([c,n])=>'<li><span style="background:'+c+'"></span>'+xml(n)+'</li>').join('')+'</ul>';
}
function detail(m){
 const items=m.kind==='map'?[...m.areas.map(a=>['영역',a.name,a.props]),...m.objects.map(o=>[o.type,o.name,o.props])]:m.nodes.map(n=>[(m.types.find(t=>t.id===n.type)||{}).name||n.type,n.title,n.props]);
 return '<table><thead><tr><th>종류</th><th>이름</th><th>속성</th></tr></thead><tbody>'+items.map(([k,n,p])=>'<tr><td>'+xml(k)+'</td><td>'+xml(n)+'</td><td>'+xml(Object.entries(p).map(([a,b])=>a+'='+b).join(', '))+'</td></tr>').join('')+'</tbody></table>';
}
// 정적 결과물: 스크립트·외부 리소스 없는 단일 HTML.
function html(m,name){
 return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+xml(name)+'</title><style>body{margin:0;padding:24px;background:#151817;color:#e9eee9;font-family:system-ui,sans-serif}h1{font-size:22px}.stage{overflow:auto;max-width:100%}.stage svg{max-width:100%;height:auto}.legend{display:flex;flex-wrap:wrap;gap:12px;padding:0;list-style:none}.legend span{display:inline-block;width:14px;height:14px;margin-right:6px;vertical-align:-2px;border-radius:3px}table{border-collapse:collapse;margin-top:16px}td,th{border:1px solid #3a423f;padding:6px 10px;text-align:left;font-size:13px}</style></head><body><h1>'+xml(name)+'</h1>'
  +legend(m)+'<div class="stage">'+svg(m,{grid:m.kind==='map'})+'</div>'+detail(m)+'</body></html>';
}
// Tiled 1.10 JSON 맵(.tmj). 팔레트 이미지는 내보내기 때 같은 폴더에 함께 쓰며 IMAGE 토큰을 그 파일 이름으로 바꾼다.
const TMJ_IMAGE='__CREATION_PALETTE_IMAGE__';
function tmj(m){
 if(m.kind!=='map')fail('Tiled 내보내기는 맵 문서만 지원합니다.');
 const t=m.tileSize,prop=p=>Object.entries(p).map(([name,value])=>({name,type:typeof value==='boolean'?'bool':typeof value==='number'?(Number.isInteger(value)?'int':'float'):'string',value}));
 let oid=1;const layers=m.layers.map((l,i)=>({id:i+1,name:l.name,type:'tilelayer',x:0,y:0,width:m.width,height:m.height,opacity:1,visible:l.visible,data:l.data.slice()}));
 layers.push({id:layers.length+1,name:'영역',type:'objectgroup',draworder:'topdown',x:0,y:0,opacity:1,visible:true,objects:m.areas.map(a=>({id:oid++,name:a.name,type:'area',x:a.x*t,y:a.y*t,width:a.w*t,height:a.h*t,rotation:0,visible:true,properties:[{name:'sourceId',type:'string',value:a.id},{name:'color',type:'color',value:'#ff'+a.color.slice(1)},...prop(a.props)]}))});
 layers.push({id:layers.length+1,name:'오브젝트',type:'objectgroup',draworder:'topdown',x:0,y:0,opacity:1,visible:true,objects:m.objects.map(o=>({id:oid++,name:o.name,type:o.type,point:true,x:o.x*t+t/2,y:o.y*t+t/2,width:0,height:0,rotation:0,visible:true,properties:[{name:'sourceId',type:'string',value:o.id},...prop(o.props)]}))});
 return{type:'map',version:'1.10',tiledversion:'1.10.2',orientation:'orthogonal',renderorder:'right-down',infinite:false,compressionlevel:-1,width:m.width,height:m.height,tilewidth:t,tileheight:t,nextlayerid:layers.length+1,nextobjectid:oid,layers,
  tilesets:[{firstgid:1,name:'palette',tilewidth:t,tileheight:t,tilecount:Math.max(1,m.palette.length),columns:Math.max(1,m.palette.length),margin:0,spacing:0,image:TMJ_IMAGE,imagewidth:Math.max(1,m.palette.length)*t,imageheight:t,
   tiles:m.palette.map((p,i)=>({id:i,type:p.id,properties:[{name:'name',type:'string',value:p.name},{name:'color',type:'color',value:'#ff'+p.color.slice(1)}]}))}]};
}
function paletteSvg(m){const t=m.tileSize,n=Math.max(1,m.palette.length);return '<svg xmlns="http://www.w3.org/2000/svg" width="'+n*t+'" height="'+t+'" viewBox="0 0 '+n*t+' '+t+'">'+m.palette.map((p,i)=>'<rect x="'+i*t+'" y="0" width="'+t+'" height="'+t+'" fill="'+p.color+'"/>').join('')+'</svg>';}
// 사람이 고치기 쉬운 원본 JSON: 맵 타일은 한 줄에 한 행.
function stringify(m){
 if(m.kind!=='map')return JSON.stringify(m,null,2);
 const rows=[],c=JSON.parse(JSON.stringify(m));c.layers.forEach((l,i)=>{rows[i]=l.data;l.data='__ROWS_'+i+'__';});
 return JSON.stringify(c,null,2).replace(/"__ROWS_(\d+)__"/g,(_a,i)=>{const d=rows[i],out=[];for(let y=0;y<m.height;y++)out.push('        '+d.slice(y*m.width,(y+1)*m.width).join(', '));return '[\n'+out.join(',\n')+'\n      ]';});
}
function label(m,x){const v=x.item||x.value;return({layer:'레이어',area:'영역',object:'오브젝트',node:'노드',edge:'연결'})[x.entity]+' · '+(x.entity==='node'?v.title:x.entity==='edge'?v.from+' → '+v.to+(v.label?' ('+v.label+')':''):v.name)+' #'+x.id;}
return{KINDS,LIMIT,NODE_W,NODE_H,TMJ_IMAGE,normalize,stringify,starter,presetName,entities,scope,selected,proposal,apply,svg,html,tmj,paletteSvg,label,bounds,edgePath};
});
