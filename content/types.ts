export const skills = ['listening', 'reading', 'writing', 'speaking'] as const;
export type Skill = typeof skills[number];
export type StudyMode = 'practice' | 'exam';
export const vstepTargets = { B1: 4, B2: 6, C1: 8.5 } as const;
export type VstepTarget = keyof typeof vstepTargets;
export const isVstepTarget = (value: unknown): value is VstepTarget => typeof value === 'string' && Object.hasOwn(vstepTargets, value);
export const fullExamIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export type ObjectiveSkill = 'listening' | 'reading';
export type OpenSkill = 'writing' | 'speaking';

export type ExamSummary = { id: number; title: string; topic: string; level: string };
export type Question = { id: string; prompt: string; options: string[]; answer: number; explanation: string; tag: string };
export type ExerciseGroup = { id: string; title: string; text: string; questions: Question[]; audio?: string };
export type OpenTask = { id: string; title: string; prompt: string; cues: string[]; tips: string[]; model: string; minimum: number };
export type PublicQuestion = Omit<Question, 'answer' | 'explanation'>;
export type PublicGroup = Omit<ExerciseGroup, 'questions'> & { questions: PublicQuestion[] };
export type PublicTask = Omit<OpenTask, 'model' | 'tips'>;

export type ExamSkill = { exam: ExamSummary; minutes: number } & (
  | { skill: ObjectiveSkill; groups: PublicGroup[] }
  | { skill: OpenSkill; tasks: PublicTask[] }
);

export type Correction = { original: string; revision: string; lesson: string };
export type PronunciationWord = {
  word: string;
  start: number;
  end: number;
  score: number;
  expected?: string;
  heard?: string;
  stress?: string;
};
export type IntonationReview = {
  score: number;
  range: number;
  advice: string[];
  moments: { start: number; end: number; tip: string }[];
};
export type PronunciationReview = {
  score: number;
  checked: number;
  words: PronunciationWord[];
  intonation?: IntonationReview;
  coverage?: { start: number; end: number };
};
export type SpeechMetrics = { duration: number; voiced: number; longestPause: number; pauses: number; spokenWords: number; pronunciation?: PronunciationReview };
export type SpeechFeedback = SpeechMetrics & { wordsPerMinute: number; score: number; advice: string[] };
export type OpenFeedback = {
  id: string;
  words: number;
  minimum: number;
  score: number;
  criteria: { label: string; score: number; note: string }[];
  corrections: Correction[];
  reviewCues: string[];
  tips: string[];
  model: string;
  response?: string;
  speech?: SpeechFeedback;
};
export type ObjectiveFeedback = {
  id: string;
  groupId: string;
  given: number | null;
  answer: number;
  explanation: string;
  tag: string;
  study: string;
};
export type Grade = { score: number } & (
  | { kind: 'objective'; correct: number; total: number; items: ObjectiveFeedback[]; transcripts: Record<string, string> }
  | { kind: 'open'; items: OpenFeedback[] }
);
export type AccountGradeSync = { userId?: string; attempt?: { id: string; date: string } };
export type StudyGrade = Grade & { accountSync?: AccountGradeSync };
