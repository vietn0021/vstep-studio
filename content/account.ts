import { skills, type Grade, type Skill, type VstepTarget } from './types.ts';

export const accountRoles = ['learner', 'editor', 'admin'] as const;
export type AccountRole = typeof accountRoles[number];
export type AccountUser = { id: string; username: string; role?: AccountRole; owner?: true };
export type AdminAccount = { id: string; username: string; role: AccountRole; owner?: true; disabled: boolean };
export type AccountProgress = { examId: number; skill: Skill; score: number; date: string };
export type AccountAttempt = AccountProgress & { id: string; grade: Grade; mode?: 'practice' | 'exam'; fullExamId?: string };
export type FullExamSummary = { examId: number; fullExamId: string; date: string; scores: { skill: Skill; score: number }[] };
export const dailyStudyBudget = { min: 2, max: 1440, defaultMinutes: 60 } as const;
export const isDailyStudyMinutes = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)
  && value >= dailyStudyBudget.min && value <= dailyStudyBudget.max;
export type VstepGoal = { target?: VstepTarget; targetDate?: string; dailyStudyMinutes?: number };
export type AccountState = VstepGoal & { user: AccountUser | null; history: AccountAttempt[]; progress: AccountProgress[]; fullExams?: FullExamSummary[]; email?: string; emailVerified?: boolean };

export type AccountMailKind = 'verify-email' | 'reset-password';
export type SendAccountMail = (kind: AccountMailKind, email: string, token: string) => Promise<void>;
export type AccountAction =
  | { action: 'login'; username: string; password: string }
  | { action: 'register'; username: string; password: string; email?: string }
  | { action: 'logout' }
  | { action: 'set-target'; target: VstepTarget | null; targetDate?: string | null; dailyStudyMinutes?: number }
  | { action: 'set-target'; target?: never; targetDate?: never; dailyStudyMinutes: number }
  | { action: 'change-password'; currentPassword: string; newPassword: string }
  | { action: 'send-verification'; email: string; currentPassword: string }
  | { action: 'verify-email'; token: string }
  | { action: 'forgot-password'; email: string }
  | { action: 'reset-password'; token: string; newPassword: string };

export const fullExamKey = ({ examId, fullExamId }: FullExamSummary | AccountAttempt) => `${examId}/${fullExamId}`;

export function completedFullExams(entries: readonly AccountAttempt[], saved: readonly FullExamSummary[] = []) {
  const summaries = new Map(saved.map((run) => [fullExamKey(run), run]));
  const groups = new Map<string, Map<Skill, AccountAttempt>>();
  for (const entry of entries) {
    if (!entry.fullExamId || !Number.isFinite(entry.score) || entry.score < 0 || entry.score > 10 || !Number.isFinite(Date.parse(entry.date))) continue;
    const key = fullExamKey(entry);
    if (summaries.has(key)) continue;
    const parts = groups.get(key) ?? new Map<Skill, AccountAttempt>();
    const previous = parts.get(entry.skill);
    if (!previous || Date.parse(previous.date) < Date.parse(entry.date)) parts.set(entry.skill, entry);
    groups.set(key, parts);
  }
  for (const [key, parts] of groups) {
    if (!skills.every((skill) => parts.has(skill))) continue;
    const rows = skills.map((skill) => parts.get(skill)!);
    const date = rows.reduce((latest, row) => Date.parse(row.date) > Date.parse(latest) ? row.date : latest, rows[0].date);
    summaries.set(key, { examId: rows[0].examId, fullExamId: rows[0].fullExamId!, date, scores: rows.map(({ skill, score }) => ({ skill, score })) });
  }
  return [...summaries.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || fullExamKey(b).localeCompare(fullExamKey(a))).slice(0, 100);
}

export function recentAccountAttempts(entries: AccountAttempt[], limit = 40) {
  const kept = entries.slice(0, limit);
  const evictedRuns = new Set(entries.slice(limit).flatMap(({ fullExamId }) => fullExamId ? [fullExamId] : []));
  return kept.filter(({ fullExamId }) => !fullExamId || !evictedRuns.has(fullExamId));
}
