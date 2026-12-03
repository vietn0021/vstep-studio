import type { DraftQuestion, DraftTask, ExamDraft } from '../content/admin-exams.ts';
import { limits, objectiveCounts, readDraft, validAudioUrl } from './admin-draft.ts';

type ObjectiveSkill = 'listening' | 'reading';
type Skill = ObjectiveSkill | 'writing' | 'speaking';
type Section = { skill: Skill; lines: string[] };
type AnswerKeys = Record<ObjectiveSkill | 'unlabelled', Map<number, number>>;
type Range = { first: number; last: number };
type ParsedQuestion = { number: number; before: string[]; question: DraftQuestion; inlineConflict: boolean };

const inputLimit = 1_500_000;
const candidateLimit = 120;
const skillNames = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói' } as const;
const roman = ['i', 'ii', 'iii', 'iv'];
const numeral = (value: string) => /^\d+$/.test(value) ? Number(value) : roman.indexOf(value.toLowerCase()) + 1;
const alpha = (value: string) => 'ABCD'.indexOf(value.normalize('NFKC').toUpperCase());
const objective = (skill?: Skill): skill is ObjectiveSkill => skill === 'listening' || skill === 'reading';

function fold(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/[–—−]/g, '-').toLowerCase();
}

const unmark = (line: string) => line.replace(/^\s*[#*=]+\s*/, '').replace(/\s+#+$|[*=]+$/g, '').trim();

function cleanLine(line: string) {
  const trimmed = line.trim().replace(/^\uFEFF/, '').replace(/^(?:[|¦│]+[ilI¡]?(?:\s+|$))+/u, '');
  // Remove short OCR page-border marks only immediately before recognizable structural labels.
  return trimmed.replace(/^(?:[^\p{L}\p{N}\s]{1,3}\s*|[^\s.():]{1,2}\s+)+(?=(?:[1-9]\d{0,2}\s*[.:)]|[A-D]\s*[.:)]|ph[ầa]n\b|part\b|passage\b|questions?\s+\d|task\s*\d))/iu, '').trim();
}

function linesFrom(text: string) {
  return text.slice(0, inputLimit).replace(/\r\n?/g, '\n').replace(/\f/g, '\n').replace(/[^\P{Cc}\t\n]/gu, '')
    .split('\n').map(cleanLine);
}

function skillHeading(line: string): Skill | undefined {
  const start = fold(unmark(line));
  const match = /^(?:(?:phan|part|section|ky nang|ki nang)\s*[ivx\d]+[\s.:)-]*)?(listening|reading|writing|speaking|nghe(?: hieu)?|doc(?: hieu)?|viet|noi)(?=$|[\s:().-])/.exec(start);
  if (!match) return;
  const rest = start.slice(match[0].length).trim();
  if (rest && !/^(?:[-:.(]|vstep\b|comprehension\b|paper\b|test\b|section\b|skill\b|instructions\b|\d+\b)/.test(rest)) return;
  if (/\b(?:passage|transcript|tapescript|answer keys?|dap an)\b/.test(start)) return;
  const name = match[1];
  if (name === 'listening' || name.startsWith('nghe')) return 'listening';
  if (name === 'reading' || name.startsWith('doc')) return 'reading';
  return name === 'writing' || name === 'viet' ? 'writing' : 'speaking';
}

function testMarker(line: string) {
  const name = fold(unmark(line));
  if (/\.{3,}|\s\d{3,}\s*$/.test(name)) return;
  const match = /^(?:(?:bo\s+)?de(?:\s+thi)?(?:\s+vstep)?(?:\s+so)?|(?:(?:vstep|mock|sample|practice|reading|listening|writing|speaking)\s+)?test(?:\s+paper)?|code|ma de|bai thi(?: thu)?)(?:\s*(?:[:#.-]|no\.?))*\s*(\d{1,4})(?=$|[\s.:)-])/.exec(name);
  if (match) return { key: match[1], standalone: !/^(?:code|ma de|listening|reading|writing|speaking)\b/.test(name) };
  if (/^(?:de thi mau|de mau|sample test|mock test|practice test|vstep sample test)\s*[.:-]*$/.test(name)) return { key: 'sample', standalone: true };
}

export function splitExamText(text: string): { label: string; text: string }[] {
  const lines = linesFrom(text);
  const found: { key: string; label: string; start: number; heading?: string }[] = [];
  let currentSkill: Skill | undefined;
  let heading: string | undefined;
  let headingIndex = -1;
  for (const [index, line] of lines.entries()) {
    const skill = skillHeading(line);
    if (skill && !/\.{3,}/.test(line)) {
      currentSkill = skill;
      heading = line;
      headingIndex = index;
    }
    const marker = testMarker(line);
    if (!marker) continue;
    const scoped = marker.standalone ? undefined : currentSkill;
    const key = `${scoped ?? 'exam'}:${marker.key}`;
    if (key === found.at(-1)?.key) continue;
    const withHeading = Boolean(scoped && heading && index - headingIndex <= 4 && headingIndex > (found.at(-1)?.start ?? -1));
    const label = scoped ? `${line.slice(0, 120)} · ${skillNames[scoped]}` : line.slice(0, 150);
    found.push({ key, label, start: withHeading ? headingIndex : index, heading: scoped && !withHeading ? heading : undefined });
    if (found.length === candidateLimit) break;
  }
  if (!found.length) {
    const source = lines.join('\n').trim();
    return source ? [{ label: 'Tài liệu', text: source }] : [];
  }
  return found.map(({ label, start, heading }, index) => ({
    label,
    text: [heading, ...lines.slice(start, found[index + 1]?.start)].filter((line) => line !== undefined).join('\n').trim(),
  }));
}

const answerHeading = /^(?:(?:bang|phan)\s+)?(?:dap an|answer keys?|answers?|key)(?:\s+(?:listening|reading|nghe(?: hieu)?|doc(?: hieu)?))?(?=$|[:.(-]|\s+\d)|^(?:listening|reading|nghe|doc)(?:\s+hieu)?\s+(?:answer keys?|answers?|dap an)(?=$|[:.(-]|\s+\d)/;

function keyHeader(line: string) {
  const name = fold(unmark(line));
  const match = answerHeading.exec(name);
  if (!match || /^(?:answer|dap an)\s*[:=-]\s*[a-d][. ]*$/.test(name)) return;
  const scoped: ObjectiveSkill | undefined = /\b(?:listening|nghe)\b/.test(name) ? 'listening' : /\b(?:reading|doc)\b/.test(name) ? 'reading' : undefined;
  const inline = unmark(line).slice(match[0].length).trim();
  return { scoped, inline };
}

function sectionsFrom(lines: string[]) {
  const sections: Section[] = [];
  const extractedKeys: { skill?: ObjectiveSkill; line: string }[] = [];
  let current: Section | undefined;
  let keys = false;
  let keyScope: ObjectiveSkill | undefined;
  for (const [index, line] of lines.entries()) {
    if (/\.{3,}\s*\d+\s*$/.test(line) || /^(?:page|trang)\s+\d+(?:\s*\/\s*\d+)?$/i.test(line)) continue;
    const header = keyHeader(line);
    if (header) {
      keys = true;
      keyScope = header.scoped ?? (current && objective(current.skill) ? current.skill : undefined);
      extractedKeys.push({ skill: keyScope, line: header.inline });
      continue;
    }
    const skill = skillHeading(line);
    if (skill) {
      const sectionFollows = lines.slice(index + 1, index + 9).some((next) => passageHeading(next) > 0 || Boolean(questionRange(next)) || Boolean(questionStart(next) && !/^[\d\s|.(),:;=a-d\-–—]+$/i.test(next)));
      if (keys && objective(skill) && !sectionFollows) keyScope = skill;
      else {
        keys = false;
        if (current?.skill !== skill) {
          current = { skill, lines: [] };
          sections.push(current);
        }
      }
      continue;
    }
    if (keys) {
      extractedKeys.push({ skill: keyScope, line });
      continue;
    }
    if (!current) {
      const name = fold(unmark(line));
      const inferred = /^(?:reading\s+)?(?:passage|text|bai doc|doan van)\s+\d/.test(name) ? 'reading'
        : /^(?:part|phan)\s*[123iv]+\b.*(?:questions?|cau)\s*\d|^(?:conversation|talk|lecture|doan nghe)\s+\d/.test(name) ? 'listening'
          : /^(?:task|bai)\s*[12]\b/.test(name) ? 'writing'
            : /^(?:part|phan)\s*[123iv]+\b.*(?:social interaction|solution discussion|topic development|tuong tac|thao luan|phat trien)/.test(name) ? 'speaking' : undefined;
      if (inferred) {
        current = { skill: inferred, lines: [] };
        sections.push(current);
      }
    }
    current?.lines.push(line);
  }
  return { sections, extractedKeys };
}

const keyPair = /(?<![\p{L}\p{N}])(?:\(\s*)?(?:q(?:uestion)?\s*)?(\d{1,3})[\s.():=\-–—]*([a-d])\b\)?/giu;
const keyDelimiters = /^[\s|.,;:=/[\]()\-–—]*$/u;

function addKey(keys: Map<number, number>, number: number, answer: number) {
  if (number < 1 || number > 75 || answer < 0) return;
  const previous = keys.get(number);
  keys.set(number, previous === undefined || previous === answer ? answer : -1);
}

function parseKeys(lines: { skill?: ObjectiveSkill; line: string }[], keys: AnswerKeys) {
  let columns: number[] = [];
  let previousScope: ObjectiveSkill | undefined;
  for (const { skill, line } of lines) {
    const current = keys[skill ?? 'unlabelled'];
    if (skill !== previousScope) columns = [];
    previousScope = skill;
    const normalized = line.normalize('NFKC').trim();
    if (!normalized || testMarker(normalized)) continue;
    const candidate = normalized.replace(/\b(?:câu|cau)\s*(?=\d)/giu, '');
    const pairs = [...candidate.matchAll(keyPair)];
    if (pairs.length && keyDelimiters.test(candidate.replace(keyPair, ''))) {
      for (const [, number, answer] of pairs) addKey(current, Number(number), alpha(answer));
      columns = [];
      continue;
    }
    const cells = normalized.replace(/^(?:câu|cau|question|đáp án|answer)\s*[:|]\s*/iu, '').split(/[\s|,;]+/).filter(Boolean);
    if (cells.length && cells.every((cell) => /^\d{1,2}$/.test(cell))) {
      columns = cells.map(Number);
    } else if (columns.length && cells.length === columns.length && cells.every((cell) => /^[a-d]$/i.test(cell))) {
      cells.forEach((cell, index) => addKey(current, columns[index], alpha(cell)));
      columns = [];
    } else {
      columns = [];
    }
  }
}

function separateKeyLines(lines: string[]) {
  let scope: ObjectiveSkill | undefined;
  return lines.flatMap((line) => {
    const header = keyHeader(line);
    const skill = skillHeading(line);
    if (header) {
      scope = header.scoped ?? scope;
      return [{ skill: scope, line: header.inline }];
    }
    if (objective(skill)) {
      scope = skill;
      return [];
    }
    return [{ skill: scope, line }];
  });
}

function questionStart(line: string) {
  const labelled = /^(?:questions?|q|câu|cau)\s*[.:#]?\s*(\d{1,3})(?!\d)(?:\s*[.)：:\-–—])?\s+(.+)$/iu.exec(line);
  const plain = /^\(?(\d{1,3})(?:\s*[.)：:|\-–—]\s*|\t+| {2,})(\S.*)$/u.exec(line);
  const spaced = /^(\d{1,2})\s+(\p{Lu}.*[?？].*)$/u.exec(line);
  const match = labelled ?? plain ?? spaced;
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 75 || /^(?:to\s+\d|[-–—]\s*\d)/iu.test(match[2])) return;
  return { number: Number(match[1]), prompt: match[2], explicit: Boolean(labelled) };
}

const optionAtStart = /^\s*(?:[•▪]|[-–])?\s*(?:\(\s*)?([A-DＡ-Ｄ])(?:[ \t]*[.．)）:：|]|\t+| {2,}|$)\s*/iu;
const optionAnywhere = /(?:^|[\s|])(?:\(\s*)?([A-DＡ-Ｄ])\s*[.．)）:：|]\s*/giu;

function splitOptions(line: string): { prefix: string; options: { index: number; text: string }[] } {
  const inline = [...line.matchAll(optionAnywhere)];
  const ordered = inline.length >= 2 && inline.every((match, i) => i === 0 || alpha(match[1]) === alpha(inline[i - 1][1]) + 1);
  if (ordered) return {
    prefix: line.slice(0, inline[0].index).trim(),
    options: inline.map((match, index) => ({ index: alpha(match[1]), text: line.slice(match.index + match[0].length, inline[index + 1]?.index).trim() })),
  };
  const atStart = optionAtStart.exec(line);
  if (atStart) return { prefix: '', options: [{ index: alpha(atStart[1]), text: line.slice(atStart[0].length).trim() }] };
  return { prefix: line, options: [] };
}

function readQuestion(lines: string[], start: NonNullable<ReturnType<typeof questionStart>>) {
  const question: DraftQuestion = { prompt: '', options: ['', '', '', ''], answer: -1, explanation: '', tag: '' };
  let field: 'prompt' | 'explanation' | 'tag' | 'answer' | number = 'prompt';
  let options = 0;
  let foundAnswer: number | undefined;
  function add(text: string) {
    if (!text || field === 'answer') return;
    if (typeof field === 'number') question.options[field] = [question.options[field], text].filter(Boolean).join('\n');
    else question[field] = [question[field], text].filter(Boolean).join('\n');
  }
  const parts = [start.prompt, ...lines];
  for (const [index, line] of parts.entries()) {
    if (!line || /^\d{1,3}$/.test(line) || questionRange(line) || testMarker(line) || /^(?:end of (?:the )?(?:test|section)|this is the end of|het phan|ket thuc phan)\b/.test(fold(line))) continue;
    const explicitAnswer = /^(?:answer|đáp án|dap an)\s*[:=-]\s*\(?([a-d])\)?(?:\s*[.)])?\s*$/iu.exec(line);
    if (explicitAnswer) {
      const recognized = alpha(explicitAnswer[1]);
      foundAnswer = foundAnswer === undefined || foundAnswer === recognized ? recognized : -1;
      field = 'answer';
      continue;
    }
    const explanation = /^(?:explanation|lời giải|giải thích|giai thich|loi giai)\s*[:=-]\s*/iu.exec(line);
    const tag = /^(?:question type|dạng câu(?: hỏi)?|dang cau(?: hoi)?|tag)\s*[:=-]\s*/iu.exec(line);
    if (explanation || tag) {
      field = explanation ? 'explanation' : 'tag';
      add(line.slice((explanation ?? tag)![0].length));
      continue;
    }
    const split = splitOptions(line);
    const loose = index > 0 && !split.options.length ? /^([A-D])\s+(.+)$/.exec(line) : null;
    if (loose) {
      const choice = alpha(loose[1]);
      const following = parts.slice(index + 1, index + 4).some((next) => {
        const label = optionAtStart.exec(next)?.[1];
        return label && alpha(label) === choice + 1;
      });
      if (following || (typeof field === 'number' && field === choice - 1)) {
        split.prefix = '';
        split.options.push({ index: choice, text: loose[2] });
      }
    }
    add(split.prefix);
    for (const option of split.options) {
      field = option.index;
      add(option.text);
      options++;
    }
  }
  if (!options && !start.explicit && !/[?？]/.test(question.prompt)) return;
  question.answer = foundAnswer ?? -1;
  return { question, inlineConflict: foundAnswer === -1 };
}

function nextPassageStart(lines: string[], start: number, end: number) {
  const fourth = lines.findIndex((line, index) => index >= start && index < end && optionAtStart.exec(line)?.[1].toUpperCase() === 'D');
  if (fourth < 0) return end;
  for (let i = fourth + 2; i + 2 < end; i++) {
    if (!lines[i - 1] && lines[i].length >= 45 && lines.slice(i, end).join(' ').length >= 220) return i;
  }
  return end;
}

function extractQuestions(lines: string[], reading: boolean) {
  const markers = lines.flatMap((line, index) => {
    const start = questionStart(line);
    return start ? [{ start, index }] : [];
  });
  const result: ParsedQuestion[] = [];
  let previousEnd = 0;
  for (const [{ start, index }, next] of markers.map((marker, index) => [marker, markers[index + 1]] as const)) {
    const matchesBoundary = reading && (start.number % 10 === 0 || (start.number > 35 && start.number % 10 === 5));
    const end = next && matchesBoundary && next.start.number === start.number + 1 ? nextPassageStart(lines, index + 1, next.index) : next?.index ?? lines.length;
    const item = readQuestion(lines.slice(index + 1, end), start);
    if (item) {
      result.push({ number: start.number, before: lines.slice(previousEnd, index), ...item });
      previousEnd = end;
    }
  }
  return result;
}

function questionRange(line: string): Range | undefined {
  const range = /^(?:(?:part|phan|section|passage|reading passage|text|bai doc|doan nghe)\s*[ivx\d]+[\s.:)-]*)?(?:questions?|cau)\s*(\d{1,3})\s*(?:-|to|den)\s*(\d{1,3})\b/.exec(fold(unmark(line)));
  if (!range) return;
  return { first: Number(range[1]), last: Number(range[2]) };
}

function passageHeading(line: string) {
  const match = /^(?:reading\s+)?(?:passage|text|bai doc|doan van)\s*(\d{1,2}|i{1,3}|iv)\b/.exec(fold(unmark(line)));
  return match ? numeral(match[1]) : 0;
}

function listeningGroup(line: string) {
  const name = fold(unmark(line));
  const match = /^(announcement|instruction|message|conversation|dialogue|talk(?:\s*\/\s*lecture)?|lecture|doan nghe|hoi thoai|thong bao|bai noi)\s*(\d{1,2})\b/.exec(name);
  if (!match) return 0;
  const index = Number(match[2]);
  if (/conversation|dialogue|hoi thoai/.test(match[1]) && index <= 3) return 8 + index;
  if (/talk|lecture|bai noi/.test(match[1]) && index <= 3) return 11 + index;
  return index;
}

function stripNoise(lines: string[]) {
  return lines.filter((line) => !testMarker(line) && !/^\d{1,3}$/.test(line) && !/^(?:directions|instructions|huong dan)\s*[:.]?$/iu.test(fold(line)));
}

function listeningText(lines: string[]) {
  const audioLine = /^(?:[aá]udio(?: url)?|recording url|tệp âm thanh|âm thanh)\s*[:=]\s*/iu;
  const transcriptLine = /^(?:transcript|tapescript|audio script|bản chép(?: lời)?|bản ghi lời)\s*[:=]\s*/iu;
  const explicitAudio = lines.find((line) => audioLine.test(line));
  const audio = explicitAudio?.replace(audioLine, '').trim() ?? '';
  const start = lines.findIndex((line) => transcriptLine.test(line));
  const content = start >= 0 ? lines.slice(start).map((line) => line.replace(transcriptLine, '')) : [];
  return { audio: validAudioUrl(audio) ? audio : '', invalidAudio: Boolean(audio && !validAudioUrl(audio)), text: stripNoise(content.filter((line) => !audioLine.test(line))).join('\n').trim() };
}

function openIndex(line: string, skill: 'writing' | 'speaking') {
  const markers = skill === 'writing' ? '(?:task|bai(?: viet)?|phan)' : '(?:part|section|task|phan|bai(?: noi)?)';
  const match = new RegExp(`^${markers}\\s*(\\d|i{1,3}|iv)(?=$|[\\s.:)\\-])`, 'u').exec(fold(unmark(line)));
  return match ? numeral(match[1]) : 0;
}

function readOpenTask(task: DraftTask, lines: string[], title: string) {
  type Field = 'prompt' | 'cues' | 'tips' | 'model';
  const chunks: Record<Field, string[]> = { prompt: [], cues: [], tips: [], model: [] };
  let field: Field = 'prompt';
  for (const line of stripNoise(lines)) {
    const header = /^(model(?: answer)?|sample answer|bài mẫu|suggested ideas|ideas|cues|gợi ý(?: triển khai)?|tips|cách làm|cách sửa)\s*(?:[:=-]\s*|$)/iu.exec(line);
    if (header) {
      const name = fold(header[1]);
      field = /model|^sample|^bai mau/.test(name) ? 'model' : /tips|cach/.test(name) ? 'tips' : 'cues';
      const text = line.slice(header[0].length).trim();
      if (text) chunks[field].push(text);
    } else if (line || field === 'prompt' || field === 'model') {
      chunks[field].push(line);
    }
  }
  return { ...task, title, prompt: chunks.prompt.join('\n').trim(), model: chunks.model.join('\n').trim(), cues: chunks.cues, tips: chunks.tips };
}

export function parseExamText(text: string, answerText = '', fallbackTitle = ''): { draft: ExamDraft; warnings: string[] } {
  const lines = linesFrom(text);
  const draft = readDraft();
  const warnings = new Set<string>();
  const keys: AnswerKeys = { listening: new Map(), reading: new Map(), unlabelled: new Map() };
  const { sections, extractedKeys } = sectionsFrom(lines);
  const keyLines = [...extractedKeys, ...separateKeyLines(linesFrom(answerText))];
  parseKeys(keyLines, keys);
  if (text.length > inputLimit || answerText.length > inputLimit) warnings.add('Văn bản vượt giới hạn nhập. Phần sau giới hạn chưa được xử lý.');

  function fit(value: string, max: number, label: string) {
    if (value.length <= max) return value;
    warnings.add(`${label} vượt ${max} ký tự. Kiểm tra phần đã được nhập.`);
    return value.slice(0, max);
  }

  const title = lines.find((line) => testMarker(line)?.standalone) || fallbackTitle;
  draft.title = fit(unmark(title), limits.title, 'Tên đề');
  for (const [field, label, pattern, maximum] of [
    ['topic', 'Chủ đề', /^(?:chủ đề|topic)\s*[:=]\s*/iu, limits.topic],
    ['level', 'Trình độ', /^(?:trình độ|level)\s*[:=]\s*/iu, limits.level],
  ] as const) {
    const metadata = lines.slice(0, 12).find((line) => pattern.test(line));
    if (metadata) draft[field] = fit(metadata.replace(pattern, ''), maximum, label);
  }

  const objectiveSkills = new Set(sections.flatMap(({ skill }) => objective(skill) ? [skill] : []));
  const globalAnswers = [...keys.unlabelled.keys()].some((number) => number > 40) && objectiveSkills.has('reading');
  if (objectiveSkills.size > 1 && keys.unlabelled.size && !globalAnswers) warnings.add('Chưa ghép đáp án chưa có nhãn kỹ năng. Hãy ghi rõ Listening hoặc Reading cho từng bảng đáp án.');
  let recognized = 0;
  for (const section of sections) {
    const { skill, lines } = section;
    if (!objective(skill)) {
      const starts = lines.flatMap((line, index) => {
        const task = openIndex(line, skill);
        return task >= 1 && task <= draft[skill].length ? [{ index, task, title: line }] : [];
      });
      if (!starts.length && stripNoise(lines).some(Boolean)) starts.push({ index: -1, task: 1, title: '' });
      starts.forEach(({ index, task, title }, offset) => {
        if (draft[skill][task - 1].prompt) {
          warnings.add(`Phần ${skillNames[skill]} có nhiều mục trùng số ${task}. Kiểm tra các bài trước khi lưu.`);
          return;
        }
        const parsed = readOpenTask(draft[skill][task - 1], lines.slice(index + 1, starts[offset + 1]?.index), title);
        const list = (values: string[], label: string) => {
          if (values.length > limits.list) warnings.add(`${label} có quá nhiều mục. Kiểm tra phần đã được nhập.`);
          return values.slice(0, limits.list).map((value) => fit(value, limits.option, label));
        };
        draft[skill][task - 1] = { ...parsed, title: fit(parsed.title, limits.title, 'Tiêu đề bài'), prompt: fit(parsed.prompt, limits.prompt, 'Yêu cầu bài'),
          model: fit(parsed.model, limits.model, 'Bài mẫu'), cues: list(parsed.cues, 'Gợi ý'), tips: list(parsed.tips, 'Cách làm') };
        if (parsed.prompt) recognized++;
      });
      continue;
    }

    const counts = objectiveCounts[skill];
    const bases = counts.map((_, index) => counts.slice(0, index).reduce((total, count) => total + count, 1));
    const sectionMarkers = lines.flatMap((line, index) => {
      const range = questionRange(line);
      const group = skill === 'reading' ? passageHeading(line) : listeningGroup(line);
      if (group && group <= counts.length) return [{ index, group, range, title: line }];
      if (range) {
        const groupForRange = bases.indexOf(range.first > 35 && skill === 'reading' ? range.first - 35 : range.first);
        if (groupForRange >= 0 && range.last - range.first + 1 === counts[groupForRange]) return [{ index, group: groupForRange + 1, range, title: line }];
      }
      return [];
    }).filter((marker, index, markers) => !(marker.range && index > 0 && markers[index - 1].group === marker.group && marker.index - markers[index - 1].index <= 2));
    const includePrefix = skill === 'listening' || sectionMarkers[0]?.group !== 1;
    const blocks = sectionMarkers.length
      ? [...(includePrefix ? [{ group: 0, range: undefined, title: '', lines: lines.slice(0, sectionMarkers[0].index) }] : []),
        ...sectionMarkers.map((marker, index) => ({ ...marker, lines: lines.slice(marker.index + 1, sectionMarkers[index + 1]?.index) }))]
      : [{ group: 0, range: undefined, title: '', lines }];
    const inspectedBlocks = blocks.map((block) => ({ ...block, questions: extractQuestions(block.lines, skill === 'reading') }));
    const numbers = inspectedBlocks.flatMap(({ questions }) => questions.map(({ number }) => number));
    const globalReading = skill === 'reading' && numbers.some((number) => number > 40) && numbers.every((number) => number > 35);
    const readingKeys = [...keys.reading.keys()];
    const globalReadingKey = readingKeys.length > 0 && readingKeys.every((number) => number > 35)
      && (globalReading || readingKeys.some((number) => number > 40) || blocks.some((block) => block.range && block.range.first > 35));

    for (const block of inspectedBlocks) {
      const { questions } = block;
      const label = `Phần ${skillNames[skill]}`;
      const localNumbers = block.group > 1 && questions.length > 0 && questions.every(({ number }) => number <= counts[block.group - 1]);
      const group = draft[skill][block.group - 1];
      if (group) {
        group.title ||= fit(block.title, limits.title, 'Tiêu đề đoạn');
        const preceding = questions[0]?.before ?? block.lines;
        if (skill === 'reading') group.text ||= fit(stripNoise(preceding).join('\n').trim(), limits.passage, 'Bài đọc');
        else {
          const audio = listeningText(preceding);
          if (audio.invalidAudio) warnings.add('Có đường dẫn âm thanh chưa hợp lệ. Hãy kiểm tra và thêm tệp thủ công.');
          if (audio.audio) group.audio ||= audio.audio;
          group.text ||= fit(audio.text, limits.passage, 'Bản chép đoạn nghe');
        }
      }
      for (const { number, question, before, inlineConflict } of questions) {
        const localNumber = globalReading || (block.range && skill === 'reading' && block.range.first > 35) ? number - 35
          : localNumbers ? bases[block.group - 1] + number - 1 : number;
        const groupIndex = bases.findIndex((first, index) => localNumber >= first && localNumber < first + counts[index]);
        if (groupIndex < 0) continue;
        const target = draft[skill][groupIndex];
        const offset = localNumber - bases[groupIndex];
        if (target.questions[offset].prompt) {
          warnings.add(`${label} có câu hỏi trùng số. Chỉ giữ lần nhận dạng đầu tiên.`);
          continue;
        }
        const keyNumber = skill === 'reading' && globalReadingKey ? localNumber + 35 : localNumber;
        let fromKey = keys[skill].get(keyNumber);
        if (fromKey === undefined && (objectiveSkills.size === 1 || globalAnswers)) {
          fromKey = keys.unlabelled.get(skill === 'reading' && (globalReading || globalAnswers) ? localNumber + 35 : localNumber);
        }
        if (inlineConflict || (fromKey !== undefined && (fromKey < 0 || (question.answer >= 0 && fromKey !== question.answer)))) {
          question.answer = -1;
          warnings.add(`${label}: có đáp án mâu thuẫn. Các câu đó được để trống.`);
        } else if (fromKey !== undefined) question.answer = fromKey;
        if (skill === 'reading' && target !== group && offset === 0 && before.some(Boolean)) target.text ||= fit(stripNoise(before).join('\n').trim(), limits.passage, 'Bài đọc');
        if (skill === 'listening' && !group && offset === 0 && before.some(Boolean)) {
          const audio = listeningText(before);
          if (audio.audio) target.audio ||= audio.audio;
          target.text ||= fit(audio.text, limits.passage, 'Bản chép đoạn nghe');
        }
        target.questions[offset] = { ...question, prompt: fit(question.prompt, limits.question, 'Câu hỏi'),
          options: question.options.map((option) => fit(option, limits.option, 'Phương án')), explanation: fit(question.explanation, limits.explanation, 'Lời giải'), tag: fit(question.tag, limits.tag, 'Dạng câu') };
        recognized++;
      }
    }
  }

  if (!recognized) warnings.add('Chưa nhận dạng được câu hỏi hoặc bài tự luận. Hãy kiểm tra bố cục và chất lượng OCR.');
  for (const skill of ['listening', 'reading'] as const) {
    const questions = draft[skill].flatMap((group) => group.questions).filter((item) => item.prompt);
    const expected = skill === 'listening' ? 35 : 40;
    if (questions.length !== expected) warnings.add(`Phần ${skillNames[skill]} nhận dạng ${questions.length}/${expected} câu.`);
    const noAnswers = questions.filter(({ answer }) => answer < 0).length;
    if (noAnswers) warnings.add(`Phần ${skillNames[skill]} có ${noAnswers} câu chưa có đáp án rõ ràng.`);
    if (questions.some(({ options }) => options.some((option) => !option))) warnings.add(`Phần ${skillNames[skill]} có câu chưa đủ 4 lựa chọn.`);
    if (questions.some(({ explanation, tag }) => !explanation || !tag)) warnings.add(`Phần ${skillNames[skill]} còn thiếu lời giải hoặc dạng câu.`);
  }
  if (draft.listening.some((group) => group.questions.some((item) => item.prompt) && (!group.audio || !group.text))) warnings.add('Một số đoạn Nghe cần bổ sung tệp âm thanh hoặc bản chép lời.');
  if (draft.reading.some((group) => group.questions.some((item) => item.prompt) && !group.text)) warnings.add('Một số đoạn Đọc chưa có văn bản bài đọc.');
  for (const skill of ['writing', 'speaking'] as const) {
    const tasks = draft[skill].filter(({ prompt }) => prompt);
    if (tasks.length !== draft[skill].length) warnings.add(`Phần ${skillNames[skill]} nhận dạng ${tasks.length}/${draft[skill].length} bài.`);
    if (tasks.some((task) => !task.model || !task.cues.length || !task.tips.length)) warnings.add(`Phần ${skillNames[skill]} cần rà soát gợi ý và bài mẫu còn thiếu.`);
  }
  return { draft, warnings: [...warnings] };
}
