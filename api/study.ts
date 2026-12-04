import { examCatalog, getReading, getSpeaking, getWriting } from '../content/exams.ts';
import { getListening } from '../content/listening.ts';
import type { ExamDraft } from '../content/admin-exams.ts';
import { fullExamIdPattern, skills, type ExamSkill, type ExamSummary, type Grade, type ObjectiveSkill, type OpenSkill, type PronunciationReview, type Skill, type SpeechMetrics } from '../content/types.ts';
import { evaluateOpen, studySuggestion } from '../server/feedback.ts';
import { isAccountOriginAllowed, readSession, saveAccountAttempt } from '../server/accounts.ts';
import { builtInAudioPath } from '../server/exam-media.ts';
import { configuredExamStore, type ExamStore } from '../server/exam-store.ts';

const minutes: Record<Skill, number> = { listening: 40, reading: 60, writing: 60, speaking: 12 };
const examId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) ? value : 0;
const isSkill = (value: unknown): value is Skill => skills.some((skill) => skill === value);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const examById = (id: number): ExamSummary | undefined => examCatalog.find((exam) => exam.id === id);
const noStore = { 'Cache-Control': 'no-store' };
const isNumberIn = (value: unknown, minimum: number, maximum: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;
const isText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const isOptionalText = (value: unknown) => value === undefined || isText(value, 240);

function isTimed(value: Record<string, unknown>, duration: number) {
  return isNumberIn(value.start, 0, duration) && isNumberIn(value.end, value.start, duration + .05);
}

function isPronunciation(value: unknown, duration: number): value is PronunciationReview {
  if (!isRecord(value) || !isNumberIn(value.score, 0, 10) || !isNumberIn(value.checked, 1, 3000) || !Number.isInteger(value.checked)) return false;
  if (!Array.isArray(value.words) || value.words.length > Math.min(15, value.checked)) return false;
  if (!value.words.every((word: unknown) => isRecord(word) && isText(word.word, 45) && isTimed(word, duration) && isNumberIn(word.score, 0, 10)
    && [word.expected, word.heard, word.stress].every(isOptionalText))) return false;
  if (value.coverage !== undefined && (!isRecord(value.coverage) || !isTimed(value.coverage, duration))) return false;
  if (value.intonation === undefined) return true;
  const review = value.intonation;
  return isRecord(review) && isNumberIn(review.score, 0, 10) && isNumberIn(review.range, 0, 48)
    && Array.isArray(review.advice) && review.advice.length <= 5 && review.advice.every((tip) => isText(tip, 320))
    && Array.isArray(review.moments) && review.moments.length <= 5 && review.moments.every((moment: unknown) => isRecord(moment) && isTimed(moment, duration) && isText(moment.tip, 320));
}

function isSpeechMetrics(value: unknown): value is SpeechMetrics {
  return isRecord(value) && isNumberIn(value.duration, .5, 360) && isNumberIn(value.voiced, .3, value.duration)
    && isNumberIn(value.longestPause, 0, value.duration - value.voiced + .15)
    && isNumberIn(value.pauses, 0, 720) && Number.isInteger(value.pauses)
    && isNumberIn(value.spokenWords, 1, Math.min(3000, value.duration * 8)) && Number.isInteger(value.spokenWords)
    && (value.pronunciation === undefined || isPronunciation(value.pronunciation, value.duration));
}

type ResolvedExam = { exam: ExamSummary; custom?: ExamDraft };

function groupsFor({ exam, custom }: ResolvedExam, skill: ObjectiveSkill) {
  if (!custom) return (skill === 'reading' ? getReading : getListening)(exam.id);
  return custom[skill].map((group, index) => {
    const id = `${skill[0]}-${exam.id}-${index + 1}`;
    return { ...group, id, questions: group.questions.map((question, index) => ({ ...question, id: `${id}-${index + 1}`, tag: question.tag || 'Tổng hợp' })) };
  });
}

function tasksFor({ exam, custom }: ResolvedExam, skill: OpenSkill) {
  if (!custom) return (skill === 'writing' ? getWriting : getSpeaking)(exam.id);
  return custom[skill].map((task, index) => ({ ...task, id: `${skill[0]}-${exam.id}-${index + 1}` }));
}

function publicExam(resolved: ResolvedExam, skill: Skill): ExamSkill {
  const { exam } = resolved;
  if (skill === 'reading' || skill === 'listening') {
    const groups = groupsFor(resolved, skill);
    return {
      exam, skill, minutes: minutes[skill],
      groups: groups.map(({ id, title, text, questions, audio }) => ({
        id, title, text: skill === 'reading' ? text : '', audio: skill === 'listening' ? audio ?? builtInAudioPath(id) : undefined,
        questions: questions.map(({ id, prompt, options, tag }) => ({ id, prompt, options, tag })),
      })),
    };
  }
  const tasks = tasksFor(resolved, skill);
  return {
    exam, skill, minutes: minutes[skill],
    tasks: tasks.map(({ id, title, prompt, cues, minimum }) => ({ id, title, prompt, cues, minimum })),
  };
}

function gradeExam(resolved: ResolvedExam, skill: Skill, answers: Record<string, unknown>, speech?: Record<string, SpeechMetrics>): Grade | undefined {
  if (skill === 'reading' || skill === 'listening') {
    const groups = groupsFor(resolved, skill);
    const allowed = new Map(groups.flatMap(({ questions }) => questions.map((question) => [question.id, question.options.length])));
    if (Object.entries(answers).some(([id, value]) => typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= (allowed.get(id) ?? 0))) return;
    const items = groups.flatMap((group) => group.questions.map((question) => ({
      id: question.id, groupId: group.id, given: (answers[question.id] as number | undefined) ?? null, answer: question.answer,
      explanation: question.explanation, tag: question.tag, study: studySuggestion(question.tag),
    })));
    const correct = items.filter(({ answer, given }) => answer === given).length;
    return {
      kind: 'objective', score: Math.round(correct / items.length * 100) / 10, correct, total: items.length, items,
      transcripts: skill === 'listening' ? Object.fromEntries(groups.map(({ id, text }) => [id, text])) : {},
    };
  }
  const tasks = tasksFor(resolved, skill);
  const allowed = new Set(tasks.map((task) => task.id));
  if (Object.entries(answers).some(([id, value]) => !allowed.has(id) || typeof value !== 'string' || value.length > 6500)) return;
  if (speech && Object.keys(speech).some((id) => !allowed.has(id) || typeof answers[id] !== 'string' || !String(answers[id]).trim())) return;
  const items = tasks.map((task) => evaluateOpen(task, (answers[task.id] as string | undefined) ?? '', skill, speech?.[task.id]));
  const weight = skill === 'writing' ? [1, 2] : [1, 1, 1];
  const score = items.reduce((sum, item, index) => sum + item.score * weight[index], 0) / weight.reduce((sum, value) => sum + value, 0);
  return { kind: 'open', score: Math.round(score * 10) / 10, items };
}

export function createStudyHandler(storeFor: () => ExamStore | undefined = configuredExamStore) {
  async function resolve(id: number): Promise<ResolvedExam | undefined> {
    const builtIn = examById(id);
    if (builtIn) return { exam: builtIn };
    if (id <= 0) return;
    const managed = await storeFor()?.find(id);
    if (managed) {
      const { id, title, level, topic, content } = managed;
      return { exam: { id, title, level, topic }, custom: content };
    }
  }

  async function fetch(request: Request): Promise<Response> {
    const { searchParams } = new URL(request.url);
    if (request.method === 'GET') {
      if (!searchParams.has('exam') && !searchParams.has('skill')) {
        try {
          const custom = await storeFor()?.visible();
          return Response.json([...examCatalog, ...(custom ?? [])], { headers: noStore });
        } catch {
          return Response.json(examCatalog, { headers: noStore });
        }
      }
      const skill = searchParams.get('skill');
      const lookup = await resolve(examId(Number(searchParams.get('exam')))).catch(() => null);
      if (lookup === null) return fail('Kho đề tùy chỉnh đang tạm gián đoạn.', 503);
      if (!lookup) return fail('Không tìm thấy đề luyện.', 404);
      if (skill === null) return Response.json(lookup.exam, { headers: noStore });
      if (!isSkill(skill)) return fail('Kỹ năng không hợp lệ.');
      return Response.json(publicExam(lookup, skill), { headers: noStore });
    }
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    let data: unknown;
    try {
      const raw = await request.text();
      if (raw.length > 60_000) return fail('Bài làm quá dài.', 413);
      data = JSON.parse(raw);
    } catch {
      return fail('Dữ liệu bài làm không hợp lệ.');
    }
    if (!isRecord(data) || !isSkill(data.skill) || !isRecord(data.answers)) return fail('Dữ liệu bài làm không hợp lệ.');
    if (data.mode !== undefined && data.mode !== 'practice' && data.mode !== 'exam') return fail('Chế độ làm bài không hợp lệ.');
    const fullExamId = data.fullExamId;
    if (fullExamId !== undefined && (typeof fullExamId !== 'string' || !fullExamIdPattern.test(fullExamId) || data.mode !== 'exam')) return fail('Mã lượt thi trọn bộ không hợp lệ.');
    const id = examId(data.exam);
    const { speech } = data;
    if (speech !== undefined && (data.skill !== 'speaking' || !isRecord(speech) || !Object.values(speech).every(isSpeechMetrics))) return fail('Thông số bản ghi không hợp lệ.');
    const lookup = await resolve(id).catch(() => null);
    if (lookup === null) return fail('Kho đề tùy chỉnh đang tạm gián đoạn.', 503);
    if (!lookup) return fail('Không tìm thấy đề luyện.', 404);
    const grade = gradeExam(lookup, data.skill, data.answers, speech as Record<string, SpeechMetrics> | undefined);
    if (!grade) return fail('Đáp án hoặc nội dung vượt giới hạn.');
    const headers = noStore;
    try {
      const user = await readSession(request);
      if (!user) return Response.json(grade, { headers });
      if (!isAccountOriginAllowed(request)) return fail('Yêu cầu không hợp lệ.', 403);
      const stored = await saveAccountAttempt(user, { examId: id, skill: data.skill, grade, mode: data.mode, fullExamId });
      return Response.json({ ...stored.grade, accountSync: { userId: user.id, attempt: { id: stored.id, date: stored.date } } }, { headers });
    } catch {
      return Response.json({ ...grade, accountSync: {} }, { headers });
    }
  }

  return { fetch };
}

export default createStudyHandler();
