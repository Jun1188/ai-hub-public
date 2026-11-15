// 공유 저장소의 스킬 평가 결과(tools/skill_eval.py)를 Hub가 읽는 한 곳 — 순위 계수, 이력 탭 기록, 승인 제안.
// 평가·압축·정리는 저장소의 Python 도구가 하고 여기서는 읽기만 한다. 파일은 이 PC의 <저장소>/.local/skill-eval/<PC>/에 있다.
// 왜: 검색 순위가 사용 횟수로 가산돼 쓰던 스킬만 계속 위에 올랐다(2026-11-15: 읽기 119회 중 상위 3개가 56%, 43개 중 23개 미사용).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const ORIGIN = 'skill-eval';
const LABEL = { evaluate: '평가', plan: '계획', compress: '압축', retire: '정리', merge: '통합 검토', improve: '개선 필요', hold: '보류',
  apply: '적용', taste: '테이스트', feedback: '피드백', boilerplate: '보일러플레이트' };
const STATUS = { ok: 'ok', applied: 'ok', skipped: 'skipped', staged: '승인 대기', 'awaiting-approval': '승인 대기', queued: '기록됨' };

const machine = () => (process.env.COMPUTERNAME || os.hostname()).toUpperCase();
function stateDir(deps = {}) {
  if (deps.skillEvalDir !== undefined) return deps.skillEvalDir;
  let root = deps.repoRoot;
  if (!root) { try { root = (deps.sharedRepo || require('./shared-repo-memory')).repoRoot(); } catch { root = null; } }
  return root ? path.join(root, '.local', 'skill-eval', deps.machine || machine()) : null;
}
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

/** skill_find 순위 계수: { 'skill:<이름>': 0.85..1.3 }. 평가표가 없으면 빈 값 — 그때는 예전 사용 횟수 가산이 쓰인다. */
function priors(deps = {}) {
  const dir = stateDir(deps);
  const table = dir && readJson(path.join(dir, 'table.json'));
  return table && table.schemaVersion === 1 && table.prior ? table.prior : {};
}

/** 이력 탭 행: 평가·계획·압축·정리·테이스트·보일러플레이트 기록(최근 300줄). */
function events(deps = {}) {
  const dir = stateDir(deps);
  const file = dir && path.join(dir, 'events.jsonl');
  if (!file || !fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-300).map((line) => {
    try { return JSON.parse(line); } catch { return null; } // 잘린 줄 하나는 건너뛴다
  }).filter(Boolean).map((r) => ({
    at: r.at, kind: 'skilleval', title: String(r.title || '').slice(0, 120), actor: LABEL[r.kind] || String(r.kind || ''),
    detail: String(r.detail || '').slice(0, 200), status: STATUS[r.status] || String(r.status || ''), durationMs: null, error: null,
  }));
}

/** 요약(화면·MCP용): 기준별 유효 가중치와 근거, 계획 요약, 점수가 낮은 스킬. */
function overview(deps = {}) {
  const dir = stateDir(deps);
  const table = dir && readJson(path.join(dir, 'table.json'));
  const plan = dir && readJson(path.join(dir, 'plan.json'));
  if (!table) return { available: false };
  return { available: true, at: table.at, criteriaRevision: table.criteriaRevision, sessions: table.sessionsInWindow, meta: table.meta,
    plan: plan ? { planId: plan.planId, summary: plan.summary } : null,
    lowest: (table.skills || []).slice(0, 10).map((s) => ({ name: s.name, score: s.score, criteria: s.criteria, sessions: s.usage.sessions })) };
}

/** RSI 제안 큐 원천: 압축·정리 계획 전체를 한 건으로 올린다 — 사람은 마지막에 한 번만 승인한다. */
function proposals(deps = {}) {
  const dir = stateDir(deps);
  const plan = dir && readJson(path.join(dir, 'plan.json'));
  if (!plan || !Array.isArray(plan.actions)) return [];
  const acts = plan.actions.filter((a) => ['compress', 'retire', 'merge', 'improve'].includes(a.action));
  if (!acts.length) return [];
  const count = (k) => acts.filter((a) => a.action === k).length;
  return [{
    title: `스킬 압축·정리 계획 ${plan.planId}: 압축 ${count('compress')} · 정리 ${count('retire')} · 통합 ${count('merge')} · 개선 ${count('improve')}`,
    loop: 'L1', component: 'c6-skills', targets: acts.map((a) => a.path),
    hypothesis: '평가표에서 점수와 사용 빈도가 모두 낮은 스킬을 압축·정리하면 세션마다 읽는 분량이 줄고 검색이 덜 쓰인 스킬에도 닿는다. ' +
      `승인하면 저장소에서 python tools/skill_eval.py apply --confirm ${plan.planId} 한 번으로 전부 적용한다. 원문은 references/full-skill.md와 Git 기록에 남는다.`,
    evidence: acts.slice(0, 10).map((a) => `${a.action} ${a.skill}: ${a.why}`),
    relevance: 0.8, evidenceStrength: 0.7, reproducibility: 0.9, risk: count('retire') ? 0.4 : 0.2, effort: 0.2,
  }];
}

module.exports = { priors, events, overview, proposals, stateDir, ORIGIN };
