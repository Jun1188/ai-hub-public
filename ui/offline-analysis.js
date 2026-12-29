import {streams, parseTiming} from '../src/core/frames/timing-csv.js';

const el = id => document.getElementById('lite-'+id);
const mb = n => (n/1048576).toFixed(2)+' MiB';
function result(out, summary, lines, report) {
  out.textContent = summary;
  const list = document.createElement('ol');
  for (const line of lines) {
    const item = document.createElement('li');
    item.textContent = line;
    list.append(item);
  }
  const save = document.createElement('button');
  save.textContent = '요약 JSON 저장';
  save.onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:1,...report},null,2)],{type:'application/json'}));
    link.download = 'hub-'+report.kind+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  out.append(list,save);
}

let source = '', choices = [], revision = 0;
const game = el('game-output');
el('log').onchange = async () => {
  const seq = ++revision;
  source = '';
  choices = [];
  el('stream').replaceChildren();
  el('measure').disabled = true;
  el('unit-label').hidden = true;
  game.textContent = '';
  const file = el('log').files[0];
  if (!file) return;
  if (file.size > 16777216) { game.textContent='16 MiB 이하로 구간을 나눠 주세요.'; return; }
  try {
    const text = await file.text();
    if (seq !== revision) return;
    choices = streams(text);
    source = text;
    choices.forEach(({pid,swapChain,count},i)=>el('stream').add(new Option('PID '+pid+' · '+swapChain+' · '+count+'행',i)));
    el('unit-label').hidden = choices[0].clock !== 'CPUStartTime';
    el('measure').disabled = false;
    game.textContent = '측정할 대상을 확인하세요. 선택한 스왑 체인만 집계합니다.';
  } catch (e) {
    if (seq === revision) game.textContent = 'CSV 열과 시간 형식을 확인하세요. ProcessID, SwapChainAddress, 시간과 프레임 길이가 필요합니다. '+e.message;
  }
};
for (const id of ['unit','stream','fps']) el(id).oninput=()=>{ game.textContent=''; };
el('measure').onclick = () => {
  const fps = el('fps').valueAsNumber;
  if (!Number.isInteger(fps) || fps<1 || fps>1000) { game.textContent='목표 FPS는 1~1000 사이의 정수로 입력하세요.'; return; }
  const selected = choices[el('stream').selectedIndex];
  if (!selected) return;
  const unit = selected.clock === 'CPUStartTime' ? el('unit').value : selected.clock === 'TimeInSeconds' ? 's' : 'ms';
  const data = parseTiming(source,{...selected,unit,userOwned:true,isolated:true,platform:'windows-native',originUs:0,originNative:0});
  if (data.status !== 'ok') {
    game.textContent = '측정값을 합산하지 않았습니다. 시간 단위, 행 순서와 원본 프레임 여부를 확인하세요. '+data.reason;
    return;
  }
  const rows = data.records.filter(r=>r.durationUs>0).sort((a,b)=>b.durationUs-a.durationUs);
  const n = rows.length;
  if (!n) { game.textContent='양수인 프레임 시간이 없습니다.'; return; }
  const percentile = q => rows[n-Math.ceil(n*q)].durationUs/1000;
  const over = rows.filter(r=>r.durationUs*fps>1e6);
  const excessMs = over.reduce((sum,r)=>sum+r.durationUs/1000-1000/fps,0);
  const worst = rows.slice(0,5).map(r=>({sample:r.sample,relativeMs:(r.timestampUs-data.records[0].timestampUs)/1000,durationMs:r.durationUs/1000,gpuBusyMs:r.gpuBusyUs===null?null:r.gpuBusyUs/1000}));
  const report = {kind:'frame-times',metric:data.metric,targetFps:fps,count:n,excluded:data.records.length-n,otherStreams:data.skipped,
    p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),overBudget:over.length,excessMs,worst};
  result(game, n+'개 측정 · 무효 '+report.excluded+'개 · 다른 대상 '+data.skipped+'개 제외\n중앙값 '+report.p50Ms.toFixed(2)+' ms · P95 '+report.p95Ms.toFixed(2)+' ms · P99 '+report.p99Ms.toFixed(2)+' ms\n'+
    fps+' FPS 기준 '+(1000/fps).toFixed(2)+' ms 초과 '+over.length+'개 ('+(100*over.length/n).toFixed(1)+'%) · 누적 초과 '+excessMs.toFixed(2)+' ms\n'+
    (n<100?'표본이 적어 상위 백분위가 불안정합니다. ':'')+'가장 긴 프레임부터 표시합니다. 같은 장면을 낮은 해상도로 다시 측정해 GPU 작업 시간과 비교하세요.',
    worst.map(r=>(r.relativeMs/1000).toFixed(3)+'초 · '+r.durationMs.toFixed(2)+' ms'+(r.gpuBusyMs===null?'':' · GPU 작업 '+r.gpuBusyMs.toFixed(2)+' ms')),report);
};

async function describe(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const tag = /^(png|jpe?g|webp)$/.test(ext)?'img':/^(mp4|webm)$/.test(ext)?'video':/^(wav|mp3)$/.test(ext)?'audio':null;
  if (!tag) return '';
  if (tag==='img' && file.size > 32*1048576) return '이미지 크기 확인 생략';
  const media = document.createElement(tag);
  const url = URL.createObjectURL(file);
  try {
    return await new Promise(resolve=>{
      const timer = setTimeout(()=>resolve('정보 읽기 시간 초과'),3000);
      const finish = text=>{ clearTimeout(timer); resolve(text); };
      media.preload='metadata';
      media.onerror=()=>finish('형식 확인 필요');
      media.onload=()=>finish(media.naturalWidth+' × '+media.naturalHeight+' px');
      media.onloadedmetadata=()=>finish((media.videoWidth?media.videoWidth+' × '+media.videoHeight+' px · ':'')+
        (Number.isFinite(media.duration)?media.duration.toFixed(1)+'초':'길이 미확인'));
      media.src=url;
    });
  } finally { media.removeAttribute('src'); URL.revokeObjectURL(url); }
}

const assets = el('media-output');
let generation = 0;
el('files').onchange=()=>{
  generation++;
  assets.textContent='';
  el('inspect').disabled=!el('files').files.length;
};
el('inspect').onclick=async()=>{
  const seq=++generation;
  const files=Array.from(el('files').files);
  if (!files.length || files.length>500) { assets.textContent='파일을 1~500개 선택하세요.'; return; }
  el('inspect').disabled=true;
  const sizes=new Map(), seen=new Map(), lines=[];
  let bytes=0, duplicateBytes=0, duplicates=0, unchecked=0, read=0;
  for (const file of files) sizes.set(file.size,(sizes.get(file.size)||0)+1);
  files.sort((a,b)=>b.size-a.size);
  try {
    for (const [i,file] of files.entries()) {
      if (seq!==generation) return;
      assets.textContent='분석 중 '+(i+1)+' / '+files.length;
      bytes+=file.size;
      let match='';
      if (sizes.get(file.size)>1) {
        if (file.size>33554432 || read+file.size>268435456) unchecked++;
        else {
          read+=file.size;
          const key=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())).join('.');
          if (seen.has(key)) {
            match=' · '+seen.get(key)+'번과 동일';
            duplicates++;
            duplicateBytes+=file.size;
          } else seen.set(key,i+1);
        }
      }
      lines.push(file.name+' · '+mb(file.size)+' · '+(await describe(file) || '용량만')+match);
    }
    if (seq!==generation) return;
    result(assets,files.length+'개 · '+mb(bytes)+' · 동일 내용의 추가 사본 '+duplicates+'개 ('+mb(duplicateBytes)+')\n'+
      '중복 비교 한도 초과 '+unchecked+'개 · 파일당 32 MiB, 누적 256 MiB까지 비교합니다.\n큰 파일부터 사용처와 원본 해상도를 확인하세요. 파일은 변경하지 않습니다.',
      lines,{kind:'asset-summary',count:files.length,bytes,duplicates,duplicateBytes,unchecked,largestBytes:files[0].size});
  } catch { if(seq===generation) assets.textContent='파일을 읽지 못했습니다. 파일 위치와 접근 권한을 확인하고 다시 선택하세요.'; }
  finally { if(seq===generation) el('inspect').disabled=false; }
};
