import assert from 'node:assert/strict';
import test from 'node:test';
import type { FullExamSummary } from '../content/account';
import { calendarDay, vietnamDay } from '../content/calendar';
import { skills, type VstepTarget } from '../content/types';
import { buildRoadmap } from '../src/daily-roadmap';

const date = '2026-12-03T03:00:00Z';
const today = vietnamDay(Date.parse(date));
const catalog = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, title: `Đề ${i + 1}`, level: 'Bậc 3–5', topic: 'VSTEP' }));
const run = (examId: number, scores: number[], completed = date): FullExamSummary => ({
  examId, fullExamId: String(examId), date: completed,
  scores: skills.map((skill, index) => ({ skill, score: scores[index] })),
});

test('ranks recent complete mocks with more weight on the newest, then schedules all skills', () => {
  const latest = run(1, [3, 7, 6, 8]);
  const previous = run(2, [7, 3, 8, 7], '2026-12-02T03:00:00Z');
  const third = run(3, [7, 8, 7, 8], '2026-11-30T03:00:00Z');
  const old = run(4, [9, 9, 0, 0], '2026-11-29T03:00:00Z');
  const plan = buildRoadmap(catalog, [latest, previous, third, old], 'C1', today);
  assert.equal(plan.recent.length, 3);
  assert.deepEqual(plan.ranking.map(({ skill }) => skill), ['listening', 'reading', 'writing', 'speaking']);
  assert.deepEqual(plan.days.map(({ primary }) => primary.skill), ['listening', 'reading', 'listening', 'writing', 'reading', 'speaking', 'listening']);
  assert.deepEqual(plan.days.map(({ day }) => day), Array.from({ length: 7 }, (_, index) => today + index));
  assert.equal(plan.comparison?.missing, 2.5);
  assert.equal(new Set(plan.days.map(({ primary }) => primary.exam.id)).size, 7);
  assert.ok(plan.days.every(({ primary }) => primary.exam.id > 4 && primary.exam.id !== plan.nextMock.id));
  assert.ok(plan.days.every(({ primary, secondary }) => primary.skill !== secondary.skill && primary.minutes === 40 && secondary.minutes === 20));
});

test('rotates lessons by cycle, changes practice with the target, and reranks after a new mock', () => {
  const old = run(1, [3, 7, 6, 8]);
  const cycle = buildRoadmap(catalog, [old], 'B2', today + 7);
  const before = buildRoadmap(catalog, [old], 'B2', today + 6);
  assert.equal(cycle.days[0].day, today + 7);
  assert.notEqual(cycle.days[0].primary.exam.id, before.days[0].primary.exam.id);
  const goals: VstepTarget[] = ['B1', 'B2', 'C1'];
  assert.equal(new Set(goals.map((target) => buildRoadmap(catalog, [old], target, today).days[0].primary.task)).size, 3);
  const recent = run(2, [9, 5, 2, 7], '2026-12-04T01:00:00Z');
  const plan = buildRoadmap(catalog, [recent, old], 'B2', today + 1);
  assert.equal(plan.days[0].primary.skill, 'writing');
  assert.equal(plan.days[0].day, today + 1);
});

test('offers a balanced week without exam scores and uses the date in Vietnam', () => {
  const plan = buildRoadmap(catalog, [run(1, [2])], 'B1', today);
  assert.equal(plan.latest, undefined);
  assert.equal(plan.balanced, true);
  assert.deepEqual(new Set(plan.days.map(({ primary }) => primary.skill)), new Set(skills));
  assert.deepEqual(new Set(plan.days.map(({ secondary }) => secondary.skill)), new Set(skills));
  assert.ok(plan.days.some(({ day }) => day === today));
  assert.equal(vietnamDay(Date.parse('2026-12-02T16:59:00Z')), today - 1);
  assert.equal(vietnamDay(Date.parse('2026-12-02T17:00:00Z')), today);
});

test('uses more time for the weakest skills near an unmet deadline and keeps each date stable', () => {
  const runs = [run(1, [3, 4, 5, 6])];
  const deadline = today + 3;
  const far = buildRoadmap(catalog, runs, 'B2', today, today + 22, 60);
  const near = buildRoadmap(catalog, runs, 'B2', today, deadline, 60);
  assert.deepEqual(far.days.slice(0, 4).map(({ primary }) => primary.skill), ['listening', 'reading', 'listening', 'writing']);
  assert.deepEqual(near.days.map(({ primary }) => primary.skill), ['reading', 'listening', 'reading', 'listening']);
  assert.ok(near.days.every(({ primary, secondary }) => primary.minutes === 45 && secondary.minutes === 15));
  assert.equal(near.days.at(-1)?.secondary.skill, 'reading');
  assert.deepEqual(buildRoadmap(catalog, runs, 'B2', today + 1, deadline, 60).days, near.days);
  assert.equal(buildRoadmap(catalog, runs, 'B1', today, deadline, 60).days[0].primary.minutes, 40);
  assert.equal(buildRoadmap(catalog, [], 'B2', today, deadline, 60).days[0].primary.minutes, 36);
});

test('fits two distinct practice blocks into the daily budget including very short sessions', () => {
  for (const budget of [2, 5, 15, 35, 60, 1440]) {
    const plan = buildRoadmap(catalog, [], 'C1', today, undefined, budget);
    for (const { primary, secondary } of plan.days) {
      assert.notEqual(primary.skill, secondary.skill);
      assert.equal(primary.minutes + secondary.minutes, budget);
      assert.ok(primary.minutes >= secondary.minutes && secondary.minutes > 0);
    }
  }
  const [short] = buildRoadmap(catalog, [run(1, [1, 2, 3, 4])], 'B1', today, undefined, 2).days;
  assert.equal(short.primary.task, 'Nghe 20 giây đầu và ghi lại một chi tiết, chẳng hạn tên hoặc giờ.');
  assert.equal(short.secondary.task, 'Đọc vài câu đầu và ghi lại ý chính bằng một cụm từ.');
  assert.deepEqual(buildRoadmap(catalog, [], 'B1', today, undefined, 1).days, buildRoadmap(catalog, [], 'B1', today).days);
});

test('keeps lessons through the active deadline and resumes weekly practice after it passes', () => {
  const runs = [run(1, [3, 4, 5, 6])];
  assert.deepEqual(buildRoadmap(catalog, runs, 'B1', today, today + 1).days.map(({ day }) => day), [today, today + 1]);
  assert.deepEqual(buildRoadmap(catalog, runs, 'B1', today, today).days.map(({ day }) => day), [today]);
  assert.equal(buildRoadmap(catalog, runs, 'B1', today, today - 1).days.length, 7);
  assert.equal(calendarDay('2026-12-26')! - today, 23);
  assert.equal(calendarDay('2026-02-29'), undefined);
});
