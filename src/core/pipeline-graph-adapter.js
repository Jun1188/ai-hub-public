'use strict';
// A graph step keeps the tail of its log as last.output; total counts everything the step wrote so the cut is reported.
const {keepTail}=require('./text-tail'),OUTPUT_LIMIT=require('./pipeline-state-graph').OUTPUT_LIMIT;
function capture(target,chunk){chunk=String(chunk);target.total=(target.total||0)+chunk.length;target.text=keepTail(target.text+chunk,OUTPUT_LIMIT).text;}
async function graphExecute(pipeline,run,io){
 const {record}=run,graph=require('./pipeline-state-graph');let preparedIndex=null;
 const result=await graph.execute(pipeline.graph,{
  checkpoint:run.graphResume?record.graphCheckpoint:undefined,stateOverride:run.stateOverride,runInput:run.graphResume?undefined:run.record.runInput,shouldStop:()=>run.cancelled,
  executeStep:async(n,data)=>{
   const index=record.steps.length;preparedIndex=index;
   record.steps.push({nodeId:n.id,name:n.name||n.step.name,type:n.step.type,status:'running',startedAt:Date.now()});
   run.graphState=data;run.graphCapture={text:'',total:0};run.graphStepData=undefined;
   io.emit('pipeline:status',{runId:record.runId,status:'running',stepIndex:index,nodeId:n.id});
   const started=Date.now();let exitCode;
   try{const step=await require('./game-pipeline-context').prepare(n);exitCode=await io.executeStep(step,index,run,record.projectId?io.tryGetProject(record.projectId):undefined);}
   catch(e){io.appendLog(record.runId,index,'[hub] '+String(e.message||e)+'\n','stderr');exitCode=-1;}
   const {text:output,total}=run.graphCapture;run.graphCapture=null;
   if(total>output.length)io.appendLog(record.runId,index,'[hub] 단계 출력 '+total+'자 중 앞 '+(total-output.length)+'자는 그래프 상태(last.output)에 담지 않았습니다. 전체는 이 로그에 있습니다.\n','stderr');
   record.steps[index].durationMs=Date.now()-started;return{exitCode,output,outputTotal:total,data:run.graphStepData};
  },
  onTransition:async(event,checkpoint)=>{
   const index=preparedIndex===null?record.steps.length:preparedIndex;
   if(preparedIndex===null)record.steps.push({nodeId:event.nodeId,name:event.nodeId,type:event.kind});
   Object.assign(record.steps[index],event);preparedIndex=null;
   record.graphCheckpoint=checkpoint;
   io.appendLog(record.runId,index,'[graph] '+event.nodeId+' #'+event.visit+' '+event.status+' -> '+(event.next||'END')+'\n','stdout');
   io.persistRun(record);io.emit('pipeline:status',{runId:record.runId,status:'running',stepIndex:index,nodeId:event.nodeId,transition:event.transition});
  },
 });
 return result.status;
}
module.exports={graphExecute,capture};
