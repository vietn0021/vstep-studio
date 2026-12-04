import assert from 'node:assert/strict';
import test from 'node:test';
import type { FullExamSummary } from '../content/account';
import { calendarDate, calendarDay } from '../content/calendar';
import { skills } from '../content/types';
import { estimateGoal } from '../src/goal-estimate';

const today = calendarDay('2026-12-04')!;
const date = (offset: number) => calendarDate(today + offset).toISOString();
const attempt = (when: string, score: number | readonly number[]): FullExamSummary => ({
  examId: 1,
  fullExamId: when,
  date: when,
  scores: skills.map((skill, index) => ({ skill, score: typeof score === 'number' ? score : score[index] })),
});

test('counts study days up to but excluding the planned date', () => {
  assert.deepEqual(estimateGoal([], 'B1', today, undefined, 60), { status: 'no-date' });
  assert.deepEqual(estimateGoal([], 'B1', today, today, 60), { status: 'elapsed' });
  assert.deepEqual(estimateGoal([], 'B1', today, today - 1, 60), { status: 'elapsed' });
  assert.deepEqual(estimateGoal([], 'B1', today, today + 1, 45), { status: 'no-score', daysLeft: 1, availableMinutes: 45 });
  assert.deepEqual(estimateGoal([], 'B1', today, today + 22, NaN), { status: 'no-score', daysLeft: 22, availableMinutes: 1320 });
});

test('requires eligible complete mocks on dates far enough apart', () => {
  const future = attempt(date(1), 10);
  const invalid = attempt('invalid', 10);
  const incomplete = attempt(date(-1), [6, 6, 6]);
  assert.deepEqual(estimateGoal([future, invalid, incomplete], 'B1', today, today + 10, 60), {
    status: 'no-score', daysLeft: 10, availableMinutes: 600,
  });
  const single = attempt(date(0), 3);
  const sameLocalDay = attempt('2026-12-03T18:00:00Z', 2);
  const previousDay = attempt(date(-1), 2);
  for (const runs of [[single], [single, sameLocalDay], [single, sameLocalDay, previousDay]]) {
    assert.deepEqual(estimateGoal(runs, 'B1', today, today + 10, 60), {
      status: 'insufficient', daysLeft: 10, availableMinutes: 600,
    });
  }
});

test('respects VSTEP half-point rounding for observed and projected hits', () => {
  const roundedHit = attempt(date(0), [3.5, 3.5, 4, 4]);
  assert.deepEqual(estimateGoal([roundedHit], 'B1', today, today + 10, 60), {
    status: 'achieved', daysLeft: 10, availableMinutes: 600,
  });
  const runs = [attempt(date(-10), 2.5), attempt(date(0), 3)];
  assert.deepEqual(estimateGoal(runs, 'B1', today, today + 15, 60), {
    status: 'on-track', daysLeft: 15, availableMinutes: 900, projectedScore: 4,
  });
});

test('models an achievable increase against the unrounded score floor', () => {
  const orderedLatest = attempt('2026-12-04T10:00:00Z', 3);
  const sameDayHigher = attempt('2026-12-04T01:00:00Z', 4);
  const runs = [sameDayHigher, attempt(date(-10), 2.5), orderedLatest, attempt(date(1), 10)];
  assert.deepEqual(estimateGoal(runs, 'B1', today, today + 10, 60), {
    status: 'behind', daysLeft: 10, availableMinutes: 600, projectedScore: 3.5, extraMinutes: 30, trial: false,
  });
  assert.deepEqual(estimateGoal(runs, 'B1', today, today + 2, 60), {
    status: 'behind', daysLeft: 2, availableMinutes: 120, projectedScore: 3, extraMinutes: 15, trial: true,
  });
});

test('offers small trial blocks during a plateau or recent decline, within the physical limit', () => {
  const flat = [attempt(date(-4), 3), attempt(date(0), 3)];
  assert.deepEqual(estimateGoal(flat, 'B1', today, today + 10, 90), {
    status: 'stalled', daysLeft: 10, availableMinutes: 900, extraMinutes: 25, trial: true,
  });
  const pullback = [attempt(date(-9), 2), attempt(date(-3), 3.5), attempt(date(0), 3)];
  assert.deepEqual(estimateGoal(pullback, 'B1', today, today + 10, 1440), {
    status: 'stalled', daysLeft: 10, availableMinutes: 14400, extraMinutes: 0, trial: true,
  });
});
