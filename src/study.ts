import type { AccountAction, AccountState, AccountAttempt } from '../content/account';
import type { Skill } from '../content/types';

export const skillNames: Record<Skill, string> = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói' };
export const alphabet = ['A', 'B', 'C', 'D'];
export const wordCount = (text: string) => text.match(/[a-z]+(?:['’][a-z]+)?|\d+/gi)?.length ?? 0;
export type Answers = Record<string, number | string>;
export type HistoryEntry = AccountAttempt;

export function fromStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

export function toStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Không thể kết nối. Vui lòng thử lại.');
  return data as T;
}

export const studyRequest = <T,>(params = '', options?: RequestInit) => requestJson<T>(`/api/study${params}`, options);

export function accountRequest(action?: AccountAction, signal?: AbortSignal) {
  return requestJson<AccountState>('/api/account', action
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action), signal }
    : { signal });
}

export function rotateExam(exams: number[], skill: Skill | 'full', excluded?: number, userId?: string) {
  const allowed = exams.filter((exam) => exam !== excluded);
  if (!allowed.length) return;
  const key = userId ? `vstep.rotation.${userId}.${skill}` : `vstep.rotation.${skill}`;
  const recent = fromStorage<number[]>(key, []);
  const next = allowed.find((id) => !recent.includes(id)) ?? [...recent].reverse().find((id) => allowed.includes(id));
  if (next !== undefined) toStorage(key, [next, ...recent.filter((id) => id !== next)].slice(0, 50));
  return next;
}

const scoreFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export const formatScore = (score: number) => scoreFormat.format(score);
