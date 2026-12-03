import assert from 'node:assert/strict';
import test from 'node:test';
import { completedFullExams, recentAccountAttempts, type AccountAttempt } from '../content/account';
import { skills } from '../content/types';
import { compareVstepTarget, fullExamResult } from '../src/vstep-score';

test('rounds each skill before rounding the mean and applies all VSTEP bands', () => {
  const at = (score: number) => fullExamResult(skills.map((skill) => ({ skill, score })))?.band.label;
  assert.deepEqual([0, 3.5, 4, 5.5, 6, 8, 8.5, 10].map(at), ['Dưới B1', 'Dưới B1', 'B1', 'B1', 'B2', 'B2', 'C1', 'C1']);
  const result = fullExamResult([8.6, 7.7, 8.73, 7.6].map((score, index) => ({ skill: skills[index], score })));
  assert.deepEqual(result?.parts.map(({ score }) => score), [8.5, 7.5, 8.5, 7.5]);
  assert.equal(result?.overall, 8);
  assert.equal(result?.band.label, 'B2');
  assert.equal(fullExamResult([5.5, 5.5, 6, 6].map((score, index) => ({ skill: skills[index], score })))?.overall, 6);
});

test('waits for all four distinct valid skill scores', () => {
  assert.equal(fullExamResult(skills.slice(0, 3).map((skill) => ({ skill, score: 8 }))), undefined);
  assert.equal(fullExamResult(skills.map((skill) => ({ skill, score: skill === 'reading' ? NaN : 8 }))), undefined);
});

test('uses the rounded overall score for the gap and retains all tied lowest skills', () => {
  const result = fullExamResult([4.1, 6.1, 4.2, 7].map((score, index) => ({ skill: skills[index], score })));
  assert.ok(result);
  assert.equal(result.overall, 5.5);
  assert.deepEqual(compareVstepTarget(result, 'B2'), {
    missing: .5, threshold: 6, weakest: [{ skill: 'listening', score: 4 }, { skill: 'writing', score: 4 }],
  });
  assert.equal(compareVstepTarget(result, 'B1').missing, 0);
  assert.equal(compareVstepTarget(result, 'C1').missing, 3);
  assert.equal(compareVstepTarget(result).missing, undefined);
});

test('does not show a truncated full result as an unfinished exam', () => {
  const attempt = (id: number, fullExamId?: string): AccountAttempt => ({
    id: String(id), examId: 1, skill: skills[id % skills.length], date: '2026-12-03', score: 0, fullExamId,
    grade: { score: 0, kind: 'open', items: [] },
  });
  const entries = [attempt(6), attempt(5, 'new'), attempt(4, 'previous'), attempt(3, 'previous'), attempt(2, 'previous'), attempt(1, 'previous')];
  assert.deepEqual(recentAccountAttempts(entries, 5).map(({ id }) => id), ['6', '5']);
  assert.deepEqual(recentAccountAttempts(entries, 6), entries);
});

test('recovers completed runs from legacy rows, keeps retakes distinct, and sorts by completion', () => {
  const run = (fullExamId: string, date: string) => skills.map((skill, i): AccountAttempt => ({
    id: `${fullExamId}/${skill}`, examId: 1, fullExamId, skill, date, score: 5 + i,
    grade: { score: 5 + i, kind: 'open', items: [] },
  }));
  const first = run('first', '2026-12-01T00:00:00Z');
  const second = run('second', '2026-12-02T00:00:00Z');
  const late = { ...first[3], date: '2026-12-02T10:30:00Z' };
  const results = completedFullExams([late, ...second, ...first, ...run('incomplete', '2026-12-03').slice(0, 3), { ...second[0], fullExamId: undefined }]);
  assert.deepEqual(results.map(({ fullExamId }) => fullExamId), ['first', 'second']);
  assert.equal(results[0].date, late.date);
  assert.deepEqual(results[1].scores.map(({ score }) => score), [5, 6, 7, 8]);
  assert.deepEqual(completedFullExams(first, results), results);
});
