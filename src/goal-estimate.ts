import { dailyStudyBudget, isDailyStudyMinutes, type FullExamSummary } from '../content/account';
import { vietnamDay } from '../content/calendar';
import { vstepTargets, type VstepTarget } from '../content/types';
import { fullExamResult, roundToHalf } from './vstep-score';

type StudyWindow = { daysLeft: number; availableMinutes: number };
type TimeSuggestion = { extraMinutes: number; trial: boolean };

export type GoalEstimate =
  | { status: 'no-date' | 'elapsed' }
  | ({ status: 'no-score' | 'achieved' | 'insufficient' } & StudyWindow)
  | ({ status: 'on-track'; projectedScore: number } & StudyWindow)
  | ({ status: 'behind'; projectedScore: number } & StudyWindow & TimeSuggestion)
  | ({ status: 'stalled' } & StudyWindow & TimeSuggestion);

function trialSuggestion(minutes: number): TimeSuggestion {
  const shortDrill = Math.max(10, Math.round(minutes / 20) * 5);
  return { extraMinutes: Math.min(30, shortDrill, dailyStudyBudget.max - minutes), trial: true };
}

export function estimateGoal(
  runs: readonly FullExamSummary[], target: VstepTarget, today: number, targetDay: number | undefined, budget: number,
): GoalEstimate {
  if (targetDay === undefined) return { status: 'no-date' };
  const daysLeft = targetDay - today;
  if (daysLeft <= 0) return { status: 'elapsed' };

  const minutes = isDailyStudyMinutes(budget) ? budget : dailyStudyBudget.defaultMinutes;
  const studyWindow = { daysLeft, availableMinutes: daysLeft * minutes };
  const validRuns = runs.flatMap((run) => {
    const timestamp = Date.parse(run.date);
    if (!Number.isFinite(timestamp)) return [];
    const day = vietnamDay(timestamp);
    if (day > today) return [];
    const result = fullExamResult(run.scores);
    if (!result) return [];
    const mean = result.parts.reduce((sum, { score }) => sum + score, 0) / result.parts.length;
    return [{ timestamp, day, mean, overall: result.overall }];
  }).sort((a, b) => b.timestamp - a.timestamp);
  const recent = validRuns.filter((run, index) => run.day !== validRuns[index - 1]?.day).slice(0, 3);
  const [latest, previous] = recent;
  if (!latest) return { status: 'no-score', ...studyWindow };

  const threshold = vstepTargets[target];
  if (latest.overall >= threshold) return { status: 'achieved', ...studyWindow };

  const earliest = recent[recent.length - 1];
  const span = latest.day - earliest.day;
  if (!previous || span < 2) return { status: 'insufficient', ...studyWindow };

  const change = latest.mean - earliest.mean;
  if (change <= 0 || latest.mean < previous.mean) return { status: 'stalled', ...studyWindow, ...trialSuggestion(minutes) };

  const projectedMean = Math.min(10, latest.mean + change * daysLeft / span);
  const projectedScore = roundToHalf(projectedMean);
  if (projectedScore >= threshold) return { status: 'on-track', ...studyWindow, projectedScore };

  // The reported score rounds to the nearest half point, so 3.75 is enough to display 4.0.
  const pointsNeeded = threshold - 0.25 - latest.mean;
  const requiredMinutes = minutes * pointsNeeded * span / (change * daysLeft);
  const extraMinutes = Math.ceil((requiredMinutes - minutes) / 5) * 5;
  const withinModel = extraMinutes <= Math.min(60, minutes, dailyStudyBudget.max - minutes);
  const suggestion = withinModel ? { extraMinutes, trial: false } : trialSuggestion(minutes);
  return { status: 'behind', ...studyWindow, projectedScore, ...suggestion };
}
