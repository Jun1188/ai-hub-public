'use strict';
async function execute(pipeline, run, io) {
  let status = 'failed';
  const row = (state) => require('./work-table').job('pipeline', run.record.runId, { worker: pipeline.id || 'run', state,
    summary: `pipeline ${pipeline.name || pipeline.id || ''}${state === 'working' ? '' : ' ' + status}` });
  row('working');
  try {
    status = await executeSteps(pipeline, run, io);
  } finally {
    row(status === 'succeeded' ? 'done' : 'failed');
  }
}

async function executeSteps(pipeline, run, io) {
  const {tryGetProject,executeStep,markRemainingSkipped,appendLog,emit,persistRun,active,flushLogBuffer,logBuffers,fileStreams}=io;
  const { record } = run;
  const project = record.projectId ? tryGetProject(record.projectId) : undefined;
  let finalStatus = 'succeeded';

  if(pipeline.graph){try{finalStatus=await require('./pipeline-graph-adapter').graphExecute(pipeline,run,io);}catch(e){finalStatus=run.cancelled?'cancelled':'failed';appendLog(record.runId,Math.max(0,record.steps.length-1),'[graph] '+e.message+'\n','stderr');}}
  else {
  for (let i = 0; i < pipeline.steps.length; i++) {
    if (run.cancelled) {
      markRemainingSkipped(record, i);
      finalStatus = 'cancelled';
      break;
    }

    const step = pipeline.steps[i];
    record.steps[i].status = 'running';
    emit('pipeline:status', { runId: record.runId, status: 'running', stepIndex: i });

    const startedAt = Date.now();
    let exitCode;
    try {
      exitCode = await executeStep(step, i, run, project);
    } catch (err) {
      appendLog(record.runId, i, `\r\n[hub] 스텝 실패: ${String(err.message || err)}\r\n`, 'stderr');
      exitCode = -1;
    }

    record.steps[i].exitCode = exitCode;
    record.steps[i].durationMs = Date.now() - startedAt;

    if (run.cancelled) {
      record.steps[i].status = 'cancelled';
      markRemainingSkipped(record, i + 1);
      finalStatus = 'cancelled';
      break;
    }

    if (exitCode === 0) {
      record.steps[i].status = 'succeeded';
    } else {
      record.steps[i].status = 'failed';
      finalStatus = 'failed';
      if (!step.continueOnError) {
        markRemainingSkipped(record, i + 1);
        break;
      }
    }
  }

  }
  // Once callers see a terminal state they can immediately read the step logs.
  // Wait for actual WriteStreams to finish, including their error path.
  const closing = [];
  for (const [key, stream] of fileStreams) {
    if (!key.startsWith(record.runId + ':')) continue;
    if (stream.once) {
      closing.push(require('node:stream/promises').finished(stream, { cleanup: true }).catch(() => {}));
    }
    stream.end();
  }
  if (closing.length) {
    // Bounded like the wait for a preceding log: a file that stops making progress must not keep the run active forever.
    const { stallWatch, INPUT_WAIT_MS } = require('./pipeline-run-logs');
    const waitMs = io.logCloseWaitMs ?? INPUT_WAIT_MS;
    const mine = [...fileStreams].filter(([key]) => key.startsWith(record.runId + ':')).map(([, stream]) => stream);
    const watch = stallWatch(() => mine.reduce((sum, stream) => sum + (Number(stream.writableLength) || 0), 0), waitMs);
    if (await Promise.race([Promise.all(closing), watch.promise]) === 'late') {
      for (const stream of mine) {
        // The run is over: a write that answers after this must not re-register the run as a failed log.
        try { stream.removeAllListeners?.('error'); stream.on?.('error', () => {}); stream.destroy?.(); } catch { /* best-effort */ }
      }
      (record.warnings = record.warnings || []).push(`step log files made no progress closing for ${waitMs / 1000}s; the stored log may be incomplete`);
    }
    watch.cancel();
  }
  for (const key of fileStreams.keys()) {
    if (key.startsWith(record.runId + ':')) fileStreams.delete(key);
  }
  flushLogBuffer(record.runId);
  logBuffers.delete(record.runId);
  record.status = finalStatus;
  record.finishedAt = new Date().toISOString();
  persistRun(record);
  active.delete(record.runId);
  emit('pipeline:status', { runId: record.runId, status: finalStatus });
  return finalStatus;
}

module.exports={execute};
