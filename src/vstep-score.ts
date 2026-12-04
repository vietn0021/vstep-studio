import { skills, vstepTargets, type Skill, type VstepTarget } from '../content/types';

export const roundToHalf = (score: number) => Math.round(score * 2) / 2;

export const vstepBands = [
  { minimum: vstepTargets.C1, label: 'C1', range: '8,5–10' },
  { minimum: vstepTargets.B2, label: 'B2', range: '6,0–8,0' },
  { minimum: vstepTargets.B1, label: 'B1', range: '4,0–5,5' },
  { minimum: 0, label: 'Dưới B1', range: 'Dưới 4,0' },
] as const;

export function fullExamResult(entries: readonly { skill: Skill; score: number }[]) {
  const parts = skills.flatMap((skill) => {
    const entry = entries.find((row) => row.skill === skill);
    if (!entry || !Number.isFinite(entry.score) || entry.score < 0 || entry.score > 10) return [];
    return [{ skill, score: roundToHalf(entry.score) }];
  });
  if (parts.length !== skills.length) return;
  const overall = roundToHalf(parts.reduce((total, entry) => total + entry.score, 0) / parts.length);
  const band = vstepBands.find(({ minimum }) => overall >= minimum)!;
  return { parts, overall, band };
}

export function compareVstepTarget(result: NonNullable<ReturnType<typeof fullExamResult>>, target?: VstepTarget) {
  const threshold = target ? vstepTargets[target] : undefined;
  const lowestScore = Math.min(...result.parts.map(({ score }) => score));
  return {
    threshold,
    missing: threshold === undefined ? undefined : Math.max(0, threshold - result.overall),
    weakest: result.parts.filter(({ score }) => score === lowestScore),
  };
}
