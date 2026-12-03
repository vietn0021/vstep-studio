import { randomUUID } from 'node:crypto';
import { examCatalog } from '../content/exams.ts';
import type { DraftGroup, ExamDraft, ManagedExam, ManagedExamChange, ManagedExamSummary } from '../content/admin-exams.ts';
import { fullExamIdPattern, type ExamSummary } from '../content/types.ts';
import { configuredBlobStorage, type AccountStorage } from './accounts.ts';
import { audioExtension, audioPath, uploadedExamAudioExists } from './exam-media.ts';

const bankPath = 'vstep/v1/exams/catalog.json';
const examPath = (key: string) => `vstep/v1/exams/content/${key}.json`;
const builtinMax = Math.max(...examCatalog.map(({ id }) => id));
const maxVisible = 50;
const listeningShape = [1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 5, 5, 5];
const readingShape = [10, 10, 10, 10];
const audioEndpoint = audioPath('');
const isLocalAudio = (source: string) => source.startsWith(audioEndpoint) && Boolean(audioExtension(source.slice(audioEndpoint.length)));

type CatalogEntry = ManagedExamSummary & { contentKey: string; publishedAudio?: string[] };
type Bank = { nextId: number; exams: CatalogEntry[] };

export class ExamStoreError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = (label: string) => new ExamStoreError(400, `${label} không hợp lệ.`);
const notFound = () => new ExamStoreError(404, 'Không tìm thấy đề tùy chỉnh.');
const stale = () => new ExamStoreError(409, 'Đề đã thay đổi. Hãy tải lại trước khi lưu.');
const unavailable = () => new ExamStoreError(503, 'Kho đề tùy chỉnh đang tạm gián đoạn. Hãy thử lại.');
const isExamId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function record(value: unknown, label: string) {
  if (!isRecord(value)) throw invalid(label);
  return value;
}

function text(value: unknown, max: number, label: string) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || /[^\P{Cc}\t\n\r]/u.test(value)) {
    throw new ExamStoreError(400, `${label} phải là văn bản tối đa ${max} ký tự.`);
  }
  return value.trim();
}

function list(value: unknown, maximum: number, label: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maximum) throw new ExamStoreError(400, `${label} có tối đa ${maximum} mục.`);
  return value;
}

function integer(value: unknown, min: number, max: number, label: string, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw invalid(label);
  return value;
}

function audioSource(value: unknown, label: string) {
  const source = text(value, 2048, label);
  if (!source) return undefined;
  if (isLocalAudio(source)) return source;
  let url: URL | undefined;
  try { url = new URL(source); } catch { /* Validation uses the same message for malformed URLs. */ }
  if (url?.protocol !== 'https:' || !/^https:\/\//i.test(source) || url.username || url.password) {
    throw new ExamStoreError(400, `${label} cần là đường dẫn HTTPS hoặc tệp âm thanh đã tải lên.`);
  }
  return url.href;
}

export function normalizeDraft(value: unknown): ExamDraft {
  const draft = record(value, 'Nội dung đề');
  const groups = (skill: 'listening' | 'reading', label: string, shape: number[]): DraftGroup[] => list(draft[skill], shape.length, label).map((value, index) => {
    const groupLabel = `${label}, đoạn ${index + 1}`;
    const group = record(value, groupLabel);
    const audio = skill === 'listening' ? audioSource(group.audio, `${groupLabel}: âm thanh`) : undefined;
    const questions = list(group.questions, shape[index], `${groupLabel}: câu hỏi`).map((value, index) => {
      const questionLabel = `${groupLabel}, câu ${index + 1}`;
      const question = record(value, questionLabel);
      return {
        prompt: text(question.prompt, 1000, `${questionLabel}: đề bài`),
        options: list(question.options, 4, `${questionLabel}: lựa chọn`).map((option) => text(option, 650, `${questionLabel}: lựa chọn`)),
        answer: integer(question.answer, -1, 3, `${questionLabel}: đáp án`, -1),
        explanation: text(question.explanation, 1500, `${questionLabel}: lời giải`),
        tag: text(question.tag, 100, `${questionLabel}: dạng câu`),
      };
    });
    return { title: text(group.title, 180, `${groupLabel}: tiêu đề`), text: text(group.text, 14_000, `${groupLabel}: văn bản`), ...(audio && { audio }), questions };
  });
  const tasks = (skill: 'writing' | 'speaking', label: string, minimums: number[]) => list(draft[skill], minimums.length, label).map((value, index) => {
    const taskLabel = `${label}, bài ${index + 1}`;
    const task = record(value, taskLabel);
    return {
      title: text(task.title, 180, `${taskLabel}: tiêu đề`),
      prompt: text(task.prompt, 3000, `${taskLabel}: đề bài`),
      cues: list(task.cues, 12, `${taskLabel}: gợi ý`).map((cue) => text(cue, 650, `${taskLabel}: gợi ý`)),
      tips: list(task.tips, 12, `${taskLabel}: cách làm`).map((tip) => text(tip, 650, `${taskLabel}: cách làm`)),
      model: text(task.model, 9000, `${taskLabel}: bài mẫu`),
      minimum: integer(task.minimum, 0, 6500, `${taskLabel}: số từ`, minimums[index]),
    };
  });
  return {
    title: text(draft.title, 180, 'Tên đề'), topic: text(draft.topic, 120, 'Chủ đề'), level: text(draft.level, 80, 'Trình độ'),
    listening: groups('listening', 'Phần Nghe', listeningShape), reading: groups('reading', 'Phần Đọc', readingShape),
    writing: tasks('writing', 'Phần Viết', [120, 250]), speaking: tasks('speaking', 'Phần Nói', [35, 60, 85]),
  };
}

function validateComplete(draft: ExamDraft) {
  function require(has: unknown, what: string) {
    if (!has) throw new ExamStoreError(422, `Chưa thể xuất bản. ${what}`);
  }
  require(draft.title && draft.topic && draft.level, 'Điền đủ tên đề, chủ đề và trình độ.');
  for (const { groups, label, shape, audio } of [
    { groups: draft.listening, label: 'Phần Nghe', shape: listeningShape, audio: true },
    { groups: draft.reading, label: 'Phần Đọc', shape: readingShape, audio: false },
  ]) {
    require(groups.length === shape.length, `${label} cần đủ ${shape.length} đoạn.`);
    groups.forEach((group, index) => {
      const groupLabel = `${label}, đoạn ${index + 1}`;
      require(group.title && (audio ? group.audio : group.text), `${groupLabel}: điền tiêu đề và ${audio ? 'tệp âm thanh' : 'bài đọc'}.`);
      require(group.questions.length === shape[index], `${groupLabel}: cần đủ ${shape[index]} câu hỏi.`);
      group.questions.forEach((question, number) => {
        require(question.prompt && Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4 && question.options.length === 4
          && question.options.every(Boolean) && new Set(question.options.map((option) => option.toLowerCase())).size === 4,
        `${groupLabel}, câu ${number + 1}: điền đề bài, 4 lựa chọn khác nhau và đáp án.`);
      });
    });
  }
  require(draft.writing.length === 2, 'Phần Viết cần 2 bài.');
  require(draft.speaking.length === 3, 'Phần Nói cần 3 bài.');
  for (const { tasks, label, writing } of [{ tasks: draft.writing, label: 'Phần Viết', writing: true }, { tasks: draft.speaking, label: 'Phần Nói', writing: false }]) {
    tasks.forEach((task, index) => {
      require(task.title && task.prompt, `${label}, bài ${index + 1}: điền tiêu đề và đề bài.`);
      require(writing ? task.minimum === [120, 250][index] : task.minimum > 0, `${label}, bài ${index + 1}: kiểm tra mốc số từ${writing ? ` (${[120, 250][index]} từ)` : ''}.`);
    });
  }
}

export function parseExamChange(value: unknown): ManagedExamChange {
  const data = record(value, 'Yêu cầu');
  const { action, id, revision } = data;
  if (action === 'save' && id === undefined && revision === undefined) return { action, content: normalizeDraft(data.content) };
  if (!isExamId(id) || typeof revision !== 'string' || !fullExamIdPattern.test(revision)) throw invalid('Mã đề hoặc phiên bản');
  if (action === 'save') return { action, id, revision, content: normalizeDraft(data.content) };
  if (action === 'publish' || action === 'archive' || action === 'restore') return { action, id, revision };
  throw invalid('Thao tác');
}

const summary = ({ id, title, topic, level }: ExamSummary): ExamSummary => ({ id, title, topic, level });
const managedSummary = ({ status, revision, ...entry }: CatalogEntry): ManagedExamSummary => ({ ...summary(entry), status, revision });

export function createExamStore(storage: AccountStorage, validateLocalAudio?: (source: string) => Promise<boolean>) {
  async function readBank() {
    const current = await storage.read(bankPath);
    return current ? { data: JSON.parse(current.body) as Bank, etag: current.etag } : { data: { nextId: builtinMax + 1, exams: [] as CatalogEntry[] } };
  }

  async function readContent(key: string) {
    const result = await storage.read(examPath(key));
    if (!result) throw unavailable();
    return JSON.parse(result.body) as ExamDraft;
  }

  return {
    async list() { return (await readBank()).data.exams.map(managedSummary); },
    async visible() { return (await readBank()).data.exams.filter(({ status }) => status === 'published').map(summary); },
    async find(id: number, allowDraft = false): Promise<ManagedExam | undefined> {
      const entry = (await readBank()).data.exams.find((exam) => exam.id === id);
      if (!entry || (entry.status === 'draft' && !allowDraft)) return;
      return { ...managedSummary(entry), content: await readContent(entry.contentKey) };
    },
    async hasPublishedAudio(source: string) {
      return isLocalAudio(source) && (await readBank()).data.exams.some(({ status, publishedAudio }) => status !== 'draft' && publishedAudio?.includes(source));
    },
    async change(change: ManagedExamChange): Promise<ManagedExam> {
      const revision = randomUUID();
      let savedContent = false;
      let checkedAudio = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        const { data, etag } = await readBank();
        const previous = data.exams.find(({ id }) => id === change.id);
        if (change.id !== undefined && !previous) throw notFound();
        if (previous && previous.revision !== change.revision) throw stale();

        let entry: CatalogEntry;
        let content: ExamDraft;
        if (change.action === 'save') {
          if (previous && previous.status !== 'draft') throw new ExamStoreError(409, 'Nội dung đề đã xuất bản được giữ nguyên để đối chiếu bài làm cũ.');
          content = change.content;
          const id = previous?.id ?? data.nextId;
          entry = { ...summary({ ...content, id }), contentKey: revision, status: 'draft', revision };
          if (!savedContent) {
            if (!await storage.write(examPath(revision), JSON.stringify(content))) throw unavailable();
            savedContent = true;
          }
        } else {
          if (!previous) throw notFound();
          const from = { publish: 'draft', archive: 'published', restore: 'archived' }[change.action];
          if (previous.status !== from) throw new ExamStoreError(409, 'Trạng thái hiện tại của đề không hỗ trợ thao tác này.');
          if (change.action !== 'archive' && examCatalog.length + data.exams.filter(({ status }) => status === 'published').length >= maxVisible) {
            throw new ExamStoreError(409, `Ngân hàng đã có ${maxVisible} đề. Hãy lưu trữ một đề tùy chỉnh để mở thêm chỗ.`);
          }
          content = await readContent(previous.contentKey);
          if (change.action === 'publish') validateComplete(content);
          const publishedAudio = [...new Set(content.listening.flatMap(({ audio }) => audio && isLocalAudio(audio) ? [audio] : []))];
          if (change.action === 'publish' && validateLocalAudio && !checkedAudio) {
            const found = await Promise.all(publishedAudio.map(validateLocalAudio));
            if (found.includes(false)) throw new ExamStoreError(422, 'Chưa thể xuất bản. Một tệp âm thanh đã tải lên không còn tồn tại.');
            checkedAudio = true;
          }
          entry = { ...previous, revision, status: change.action === 'archive' ? 'archived' : 'published', publishedAudio };
        }

        const updated: Bank = {
          nextId: previous ? data.nextId : data.nextId + 1,
          exams: previous ? data.exams.map((old) => old.id === entry.id ? entry : old) : [...data.exams, entry],
        };
        if (await storage.write(bankPath, JSON.stringify(updated), { ifMatch: etag })) return { ...managedSummary(entry), content };
      }
      throw unavailable();
    },
  };
}

export type ExamStore = ReturnType<typeof createExamStore>;

export function configuredExamStore() {
  const storage = configuredBlobStorage();
  return storage && createExamStore(storage, uploadedExamAudioExists);
}

export async function isPublishedExamAudio(source: string) {
  return await configuredExamStore()?.hasPublishedAudio(source) ?? false;
}
