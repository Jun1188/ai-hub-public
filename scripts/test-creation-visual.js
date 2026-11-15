'use strict';
// 리소스 제작실 맵·노드 시각 문서: 원본 JSON 검증, AI 변경안의 선택 범위, 저장소 리비전, HTML·Tiled 출력, 화면 연결을 오프라인으로 확인한다.
// 증명하지 않는 것: 실제 Electron 화면의 끌기·칠하기 조작감, PNG 렌더링, 파일 저장 대화상자.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const M=require('../ui/creation-visual-model');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-creation-visual-'));
const store=require('../src/core/creation-studio').createStore(root);
let checks=0;const check=(name,fn)=>{try{fn();checks++;}catch(e){e.message=name+': '+e.message;throw e;}};
try{
 const map=M.starter('map'),graphs=['dialogue','quest','skill','custom'].map(p=>M.starter('graph',p));
 check('starters',()=>{assert.equal(map.layers[0].data.length,map.width*map.height);for(const g of graphs)assert.ok(g.nodes.length>=2&&g.edges.length>=1);assert.equal(graphs[0].preset,'dialogue');});
 check('normalize strips unknown fields',()=>{const g=M.normalize({...graphs[3],extra:1,nodes:graphs[3].nodes.map(n=>({...n,onclick:'x'}))});assert.equal(g.extra,undefined);assert.equal(g.nodes[0].onclick,undefined);});
 const bad=(label,mutate,re)=>check('rejects '+label,()=>{const v=JSON.parse(JSON.stringify(label.startsWith('map')?map:graphs[0]));mutate(v);assert.throws(()=>M.normalize(v),re);});
 bad('graph unknown node type',g=>{g.nodes[0].type='missing';},/종류/);
 bad('graph edge to missing node',g=>{g.edges[0].to='nope';},/노드가 없습니다/);
 bad('graph duplicate id',g=>{g.edges[0].id=g.nodes[0].id;},/겹칩니다/);
 bad('graph bad id',g=>{g.nodes[0].id='1<script>';},/ID/);
 bad('graph prototype prop',g=>{g.nodes[0].props=JSON.parse('{"__proto__":"x"}');},/속성/);
 bad('graph bad color',g=>{g.types[0].color='red;background:url(x)';},/색상/);
 bad('map tile outside palette',m=>{m.layers[0].data[0]=99;},/타일 번호/);
 bad('map data length',m=>{m.layers[0].data.pop();},/data/);
 bad('map area outside grid',m=>{m.areas[0].w=999;},/영역 너비/);
 bad('map oversize',m=>{m.width=500;},/가로/);
 check('source JSON round trip, map rows on one line',()=>{const text=M.stringify(map);assert.deepEqual(JSON.parse(text),map);assert.ok(text.includes(map.layers[0].data.slice(0,map.width).join(', ')));for(const g of graphs)assert.deepEqual(JSON.parse(M.stringify(g)),g);});
 check('kind cannot change',()=>assert.throws(()=>M.normalize(map,'graph'),/종류/));

 // 정적 결과물: 입력 글자는 모두 이스케이프하고 스크립트를 만들지 않는다.
 const hostile=JSON.parse(JSON.stringify(graphs[3]));hostile.nodes[0].title='<script>alert(1)</script>';hostile.nodes[0].props={note:'"><img onerror=x>'};
 const html=M.html(M.normalize(hostile),'<b>이름</b>');
 check('html escapes and has no script',()=>{assert.ok(!/<script|<img|onerror=x>/i.test(html));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;b&gt;이름'));});
 check('svg marks selection',()=>{assert.ok(M.svg(graphs[0],{selected:new Set(['start'])}).includes('cv-node cv-sel'));assert.ok(M.svg(map).includes('data-id="chest"'));});

 const t=M.tmj(map);
 check('tmj structure',()=>{
  assert.equal(t.layers.filter(l=>l.type==='tilelayer').length,map.layers.length);assert.deepEqual(t.layers[0].data,map.layers[0].data);
  assert.equal(t.tilesets[0].image,M.TMJ_IMAGE);assert.equal(t.tilesets[0].tilecount,map.palette.length);
  const objects=t.layers.find(l=>l.name==='오브젝트').objects;assert.equal(objects[0].x,map.objects[0].x*map.tileSize+map.tileSize/2);assert.ok(objects[0].point);
  assert.equal(t.nextobjectid,map.areas.length+map.objects.length+1);
 });
 check('tmj refuses graphs',()=>assert.throws(()=>M.tmj(graphs[0]),/맵/));

 // AI 변경안: 선택 범위 안 수정, 새 개체 추가, 선택 노드에 닿는 연결만 허용.
 const dlg=graphs[0];
 check('apply adds connected node',()=>{const r=M.apply(dlg,{summary:'s',operations:[{op:'add',target:'more',value:{entity:'node',type:'line',title:'추가',x:10,y:300}},{op:'add',target:'e-more',value:{entity:'edge',from:'start',to:'more',label:'더'}},{op:'set',target:'start',value:{title:'바뀜'}}]},['start']);
  assert.equal(r.nodes.find(n=>n.id==='start').title,'바뀜');assert.ok(r.edges.some(e=>e.id==='e-more'));assert.equal(dlg.nodes[0].title,'안녕, 여행자.');});
 check('apply rejects outside selection',()=>assert.throws(()=>M.apply(dlg,{summary:'s',operations:[{op:'set',target:'bye',value:{title:'x'}}]},['start']),/선택 범위/));
 check('apply rejects unrelated edge',()=>assert.throws(()=>M.apply(dlg,{summary:'s',operations:[{op:'add',target:'e-x',value:{entity:'edge',from:'ask',to:'bye'}}]},['start']),/선택한 노드/));
 check('apply rejects id change',()=>assert.throws(()=>M.apply(dlg,{summary:'s',operations:[{op:'set',target:'start',value:{id:'other'}}]},['start']),/필드/));
 check('apply needs selection',()=>assert.throws(()=>M.apply(dlg,{summary:'s',operations:[{op:'remove',target:'start'}]},[]),/선택/));
 check('remove node drops its edges',()=>{const r=M.apply(dlg,{summary:'s',operations:[{op:'remove',target:'ask'}]},['ask']);assert.ok(!r.edges.some(e=>e.from==='ask'||e.to==='ask'));});
 check('selected edges follow nodes',()=>assert.deepEqual(M.selected(dlg,['ask']).map(x=>x.id).sort(),['ask','e1','e3']));
 check('tiles only inside selected area',()=>{
  const r=M.apply(map,{summary:'s',operations:[{op:'tiles',target:'spawn',value:{layer:'decor',cells:[[1,1,2],[2,2,2]]}}]},['spawn']);assert.equal(r.layers[1].data[1*map.width+1],2);
  assert.throws(()=>M.apply(map,{summary:'s',operations:[{op:'tiles',target:'spawn',value:{layer:'decor',cells:[[10,10,2]]}}]},['spawn']),/영역 밖/);
  assert.throws(()=>M.apply(map,{summary:'s',operations:[{op:'tiles',target:'chest',value:{layer:'decor',cells:[[12,3,1]]}}]},['chest']),/영역이어야/);
 });
 check('apply result is validated',()=>assert.throws(()=>M.apply(dlg,{summary:'s',operations:[{op:'set',target:'start',value:{type:'missing'}}]},['start']),/종류/));
 check('proposal op limit',()=>assert.throws(()=>M.proposal({summary:'s',operations:Array(81).fill({op:'remove',target:'a'})}),/1–80/));

 // 저장소: 웹 문서와 같은 리비전·.previous·변경안 규칙을 쓴다.
 const doc=store.create('대화',dlg,'graph');
 check('store create and list kind',()=>{assert.equal(doc.kind,'graph');assert.equal(store.list().find(x=>x.id===doc.id).kind,'graph');});
 const moved=JSON.parse(JSON.stringify(dlg));moved.nodes[0].x=99;
 const saved=store.save({id:doc.id,revision:0,name:'대화',project:moved,selection:['start']});
 check('store save revision and previous',()=>{assert.equal(saved.revision,1);assert.ok(fs.existsSync(path.join(root,doc.id+'.json.previous')));assert.equal(store.save({...saved}).revision,1);});
 check('store rejects stale save',()=>assert.throws(()=>store.save({id:doc.id,revision:0,project:moved}),/다른 편집/));
 check('store rejects kind switch',()=>assert.throws(()=>store.save({id:doc.id,revision:1,project:map}),/종류/));
 check('store rejects invalid save without writing',()=>{const broken=JSON.parse(JSON.stringify(moved));broken.edges[0].to='gone';assert.throws(()=>store.save({id:doc.id,revision:1,project:broken}));assert.equal(store.read(doc.id).revision,1);});
 const proposal=store.propose({id:doc.id,baseRevision:1,summary:'제목',operations:[{op:'set',target:'start',value:{title:'새 인사'}}]});
 check('store propose in scope',()=>{assert.deepEqual(proposal.scope,['start']);assert.equal(store.read(doc.id).nodes,undefined);assert.equal(store.read(doc.id).project.nodes[0].title,'안녕, 여행자.');});
 check('store propose out of scope',()=>assert.throws(()=>store.propose({id:doc.id,baseRevision:1,summary:'x',operations:[{op:'remove',target:'bye'}]}),/선택 범위/));
 check('store rejects web ops on graph',()=>assert.throws(()=>store.propose({id:doc.id,baseRevision:1,summary:'x',operations:[{op:'style',target:'start',value:{color:'red'}}]}),/set·add·remove·tiles/));
 const mapDoc=store.create('맵',map,'map');
 check('store map doc',()=>{assert.equal(mapDoc.kind,'map');assert.throws(()=>store.create('x',map,'graph'),/종류/);assert.throws(()=>store.create('x',map,'video'),/종류/);});
 check('legacy web doc unchanged',()=>{const web=store.create('웹',{pages:[{component:{type:'wrapper',components:[]}}]});assert.equal(web.kind,'web');assert.equal(store.list().find(x=>x.id===web.id).kind,'web');});
 check('assistant schema lists visual ops',()=>{const ops=require('../src/core/creation-assistant').schema.properties.operations.items.properties.op.enum;for(const op of ['set','add','tiles'])assert.ok(ops.includes(op));});

 // 화면 연결: 편집기 요소와 스크립트 순서(모델 → 편집기 → 제작실).
 const index=fs.readFileSync(path.join(__dirname,'..','ui','index.html'),'utf8');
 check('index wiring',()=>{
  for(const s of ['id="cs-visual"','class="cs-toolbar cv-tools"','class="cv-stage"','class="cv-inspector"','class="cv-json"','class="hint cv-json-error"','id="cs-new-kind"','id="cs-export-tmj"','id="cs-export-png"'])assert.ok(index.includes(s),s);
  const at=f=>index.indexOf('<script src="'+f+'"></script>');assert.ok(at('creation-visual-model.js')>0&&at('creation-visual-model.js')<at('tabs/creation-visual.js')&&at('tabs/creation-visual.js')<at('tabs/creation-studio.js'));
 });
 console.log('Creation visual: '+checks+' checks passed; no models, windows or file dialogs used');
}finally{fs.rmSync(root,{recursive:true,force:true});}
