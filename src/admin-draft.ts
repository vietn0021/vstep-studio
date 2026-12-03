import type { DraftGroup, DraftQuestion, DraftTask, ExamDraft } from '../content/admin-exams';

export const objectiveCounts = { listening: [1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 5, 5, 5], reading: [10, 10, 10, 10] };
export const openMinimums = { writing: [120, 250], speaking: [35, 60, 85] };
export const maxAudioBytes = 3_500_000;
export const limits = { title: 180, topic: 120, level: 80, audio: 2048, passage: 14_000, question: 1000, option: 650, explanation: 1500, tag: 100, prompt: 3000, model: 9000, list: 12 };

const record = (data: unknown): Record<string, unknown> => {
  if (data === undefined) return {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Mẫu đề chứa một mục chưa đúng định dạng đối tượng.');
  return data as Record<string, unknown>;
};

function text(value: unknown, max: number) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max) throw new Error(`Mẫu đề có một trường văn bản không hợp lệ hoặc vượt quá ${max} ký tự.`);
  return value;
}

function array(value: unknown, max: number) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) throw new Error(`Mẫu đề có một danh sách không hợp lệ hoặc vượt quá ${max} mục.`);
  return value;
}

export function readDraft(data: unknown = undefined): ExamDraft {
  const source = record(data);
  function groups(skill: keyof typeof objectiveCounts): DraftGroup[] {
    const values = array(source[skill], objectiveCounts[skill].length);
    return objectiveCounts[skill].map((count, index) => {
      const group = record(values[index]);
      const questions = array(group.questions, count);
      return {
        title: text(group.title, limits.title), text: text(group.text, limits.passage),
        ...(skill === 'listening' && { audio: text(group.audio, limits.audio) }),
        questions: Array.from({ length: count }, (_, i): DraftQuestion => {
          const item = record(questions[i]);
          const options = array(item.options, 4);
          const answer = item.answer ?? -1;
          if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < -1 || answer > 3) throw new Error('Đáp án phải là -1 nếu để trống hoặc từ 0 đến 3 ứng với A–D.');
          return {
            prompt: text(item.prompt, limits.question), options: Array.from({ length: 4 }, (_, option) => text(options[option], limits.option)),
            answer, explanation: text(item.explanation, limits.explanation), tag: text(item.tag, limits.tag),
          };
        }),
      };
    });
  }
  function tasks(skill: keyof typeof openMinimums): DraftTask[] {
    const values = array(source[skill], openMinimums[skill].length);
    return openMinimums[skill].map((minimum, index) => {
      const task = record(values[index]);
      const parsedMinimum = skill === 'writing' ? minimum : task.minimum ?? minimum;
      if (typeof parsedMinimum !== 'number' || !Number.isInteger(parsedMinimum) || parsedMinimum < 0 || parsedMinimum > 6500) throw new Error('Mốc số từ phải là số nguyên từ 0 đến 6500.');
      return {
        title: text(task.title, limits.title), prompt: text(task.prompt, limits.prompt), model: text(task.model, limits.model), minimum: parsedMinimum,
        cues: array(task.cues, limits.list).map(item => text(item, limits.option)), tips: array(task.tips, limits.list).map(item => text(item, limits.option)),
      };
    });
  }
  return {
    title: text(source.title, limits.title), topic: text(source.topic, limits.topic), level: source.level === undefined ? 'Bậc 3–5' : text(source.level, limits.level),
    listening: groups('listening'), reading: groups('reading'), writing: tasks('writing'), speaking: tasks('speaking'),
  };
}

export function validAudioUrl(value: string) {
  if (/^\/api\/exam-audio\?file=[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:mp3|wav|m4a|ogg)$/i.test(value)) return true;
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

export function audioMime(file: File) {
  const known = { 'audio/mpeg': 'audio/mpeg', 'audio/mp3': 'audio/mpeg', 'audio/wav': 'audio/wav', 'audio/x-wav': 'audio/wav', 'audio/mp4': 'audio/mp4', 'audio/x-m4a': 'audio/mp4', 'audio/ogg': 'audio/ogg' } as Record<string, string>;
  const extensions = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' } as Record<string, string>;
  return known[file.type] ?? extensions[file.name.toLowerCase().split('.').at(-1) ?? ''];
}
