// 스킬 평가 결과 읽기(src/core/skill-eval.js): 순위 계수, 이력 행, 승인 제안 한 건, 그리고 검색 순위가 평가표를 따르는지.
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const skillEval = require('../src/core/skill-eval');
const index = require('../src/core/cache/skill-index');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-skill-eval-'));
const deps = { skillEvalDir: dir };

// 1) 파일이 없으면 빈 값 — 검색·이력·제안이 모두 조용히 비어야 한다
assert.deepEqual(skillEval.priors(deps), {});
assert.deepEqual(skillEval.events(deps), []);
assert.deepEqual(skillEval.proposals(deps), []);
assert.equal(skillEval.overview(deps).available, false);
assert.deepEqual(skillEval.events({ skillEvalDir: null }), []);

// 2) 평가표·계획·기록을 읽는다
fs.writeFileSync(path.join(dir, 'table.json'), JSON.stringify({ schemaVersion: 1, at: '2026-11-15T00:00:00+00:00', criteriaRevision: 1, sessionsInWindow: 36,
  meta: { criteria: {} }, prior: { 'skill:popular': 0.9, 'skill:quiet': 1.25 },
  skills: [{ name: 'popular', score: 0.4, criteria: {}, usage: { sessions: 30 } }, { name: 'quiet', score: 0.9, criteria: {}, usage: { sessions: 0 } }] }));
fs.writeFileSync(path.join(dir, 'plan.json'), JSON.stringify({ planId: 'abc123def456', summary: { compress: 1, keep: 1 }, actions: [
  { skill: 'big', path: 'skills/x/big/SKILL.md', action: 'compress', why: '본문 20000자 > 8000자, 사용 적음' },
  { skill: 'fine', path: 'skills/x/fine/SKILL.md', action: 'keep', why: '점수 0.9' }] }));
fs.writeFileSync(path.join(dir, 'events.jsonl'), [
  JSON.stringify({ at: '2026-11-15T00:00:01+00:00', kind: 'evaluate', title: '스킬 2개 평가', detail: 'quality×1.00', status: 'ok' }),
  '{"at": "2026-11-15T00:00:02+00:00", "kind": "compress", "title": "big", "status": "sta', // 잘린 줄
  JSON.stringify({ at: '2026-11-15T00:00:03+00:00', kind: 'plan', title: '계획 abc123def456', status: 'awaiting-approval' }),
].join('\n') + '\n');

assert.equal(skillEval.priors(deps)['skill:quiet'], 1.25);
const rows = skillEval.events(deps);
assert.equal(rows.length, 2);
assert.deepEqual(rows.map((r) => [r.kind, r.actor, r.status]), [['skilleval', '평가', 'ok'], ['skilleval', '계획', '승인 대기']]);
const [proposal] = skillEval.proposals(deps);
assert(proposal.title.includes('abc123def456') && proposal.title.includes('압축 1'));
assert.deepEqual(proposal.targets, ['skills/x/big/SKILL.md']);
assert(proposal.hypothesis.includes('apply --confirm abc123def456'));
assert.equal(skillEval.overview(deps).plan.planId, 'abc123def456');

// 3) 검색 순위: 같은 어휘 점수면 평가표의 계수가 정한다 — 많이 쓰였다는 이유만으로 위에 오르지 않는다
const built = index.buildFromEntries([
  { kind: 'skill', name: 'popular', description: 'write release notes for a product', category: 'writing', path: 'skills/writing/popular/SKILL.md', headings: [] },
  { kind: 'skill', name: 'quiet', description: 'write release notes for a product', category: 'writing', path: 'skills/writing/quiet/SKILL.md', headings: [] },
]);
const usage = { 'skill:popular': 500 };
const byUse = index.search(built, 'release notes', { usage });
assert.equal(byUse[0].name, 'popular'); // 평가표가 없을 때의 예전 동작
const byEval = index.search(built, 'release notes', { usage, prior: skillEval.priors(deps) });
assert.equal(byEval[0].name, 'quiet');

fs.rmSync(dir, { recursive: true, force: true });
console.log('Skill eval: empty state, priors, history rows with a torn line, one approval proposal, ranking by evaluation instead of use count passed');
