import type { ExerciseGroup, ExamSummary, OpenTask, Question } from './types.ts';

export type DraftQuestion = Omit<Question, 'id'>;
export type DraftGroup = Omit<ExerciseGroup, 'id' | 'questions'> & { questions: DraftQuestion[] };
export type DraftTask = Omit<OpenTask, 'id'>;

export type ExamDraft = Omit<ExamSummary, 'id'> & {
  listening: DraftGroup[];
  reading: DraftGroup[];
  writing: DraftTask[];
  speaking: DraftTask[];
};

export type ManagedExamStatus = 'draft' | 'published' | 'archived';
export type ManagedExamSummary = ExamSummary & { status: ManagedExamStatus; revision: string };
export type ManagedExam = ManagedExamSummary & { content: ExamDraft };
export type ManagedExamChange =
  | { action: 'save'; id?: number; revision?: string; content: ExamDraft }
  | { action: 'publish' | 'archive' | 'restore'; id: number; revision: string };

export const adminExamRequestLimit = 512_000;
