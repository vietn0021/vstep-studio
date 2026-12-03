import assert from 'node:assert/strict';
import test from 'node:test';
import { parseExamText, splitExamText } from '../src/import-exam-parser.ts';

const choice = (n: number) => `${n}. When does the workshop begin?\nA. At seven\nB. At eight\nC. At nine\nD. At ten`;
const choices = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => choice(from + i)).join('\n');

test('splits explicitly numbered exams and keeps the skill heading on individually numbered banks', () => {
  const units = splitExamText(`MỤC LỤC\nĐề số 1 .......... 3\nĐỀ SỐ 1 — Downtown\nLISTENING\n${choice(1)}\nĐỀ SỐ 2\nREADING\n${choice(1)}`);
  assert.equal(units.length, 2);
  assert.equal(units[0].label, 'ĐỀ SỐ 1 — Downtown');
  assert.match(units[1].text, /READING/);
  assert.doesNotMatch(units[0].text, /ĐỀ SỐ 2/);
  const bank = splitExamText(`ĐỀ THI MẪU\nPHẦN 1: NGHE HIỂU – VSTEP\n${choice(1)}\nPHẦN I: READING\nCODE 1\nPASSAGE 1\nOne text\n${choice(1)}\nCODE 2\nPASSAGE 1\nA second text\n${choice(1)}`);
  assert.equal(bank.length, 3);
  assert.doesNotMatch(bank[0].text, /CODE 1/);
  assert.match(bank[2].text, /^PHẦN I: READING\nCODE 2/);
  assert.equal(parseExamText(bank[2].text).draft.reading[0].text, 'A second text');
});

test('maps four sections, supports the 8/12/15 question ranges, and preserves what is provided', () => {
  const group = (start: number, end: number) => `Questions ${start}–${end}. Listen to the next recording.\nTranscript: Actual transcript ${start}.\nAudio: https://study.example/track${start}.mp3\n${choices(start, end)}`;
  const sample = [
    'ĐỀ THI MẪU', 'PHẦN 1: NGHE HIỂU – VSTEP', 'PART 1–Questions 1–8',
    'Answer the questions using the correct option.', choices(1, 8),
    'PART 2–Questions 9–20', group(9, 12), group(13, 16), group(17, 20),
    'PART 3–Questions 21–35', group(21, 25), group(26, 30), group(31, 35),
    'PHẦN 2: ĐỌC HIỂU – VSTEP', 'PASSAGE 1 — Questions 1–10', 'A reading passage about a workshop.', choices(1, 10),
    'PASSAGE 2', 'A second passage about travel.', choices(1, 10),
    'PASSAGE 3', 'A third passage about birds.', choices(21, 30),
    'PASSAGE 4', 'A fourth passage about local history.', choices(31, 40),
    'PHẦN 3: VIẾT – VSTEP', 'TASK 1', 'Write a letter asking about a workshop.', 'Gợi ý: Ask about the price.',
    'TASK 2', 'Write an essay about changing a plan.', 'Model answer: An explicitly supplied model.',
    'PHẦN 4: NÓI – VSTEP', 'Part 1: Social Interaction', 'Tell us about your neighbourhood.',
    'Part 2: Solution Discussion', 'Choose the best route.', 'Part 3: Topic Development', 'Ways to make streets safer.',
  ].join('\n');
  const { draft, warnings } = parseExamText(sample, 'Listening\n1B 8C 9D 35A\nReading\n1-A; 11-C; 40-D');
  assert.equal(draft.title, 'ĐỀ THI MẪU');
  assert.deepEqual(draft.listening.map(({ questions }) => questions.filter(({ prompt }) => prompt).length), [1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 5, 5, 5]);
  assert.equal(draft.listening[0].questions[0].answer, 1);
  assert.equal(draft.listening[7].questions[0].answer, 2);
  assert.equal(draft.listening[7].questions[0].options[3], 'At ten');
  assert.equal(draft.listening[8].questions[0].answer, 3);
  assert.equal(draft.listening[8].text, 'Actual transcript 9.');
  assert.equal(draft.listening[8].audio, 'https://study.example/track9.mp3');
  assert.equal(draft.listening[8].questions[1].answer, -1);
  assert.equal(draft.listening[13].questions[4].answer, 0);
  assert.equal(draft.listening[0].audio, '');
  assert.deepEqual(draft.reading.map(({ questions }) => questions.filter(({ prompt }) => prompt).length), [10, 10, 10, 10]);
  assert.equal(draft.reading[0].text, 'A reading passage about a workshop.');
  assert.equal(draft.reading[1].questions[0].answer, 2);
  assert.equal(draft.reading[3].questions[9].answer, 3);
  assert.deepEqual(draft.writing[0].cues, ['Ask about the price.']);
  assert.equal(draft.writing[0].model, '');
  assert.equal(draft.writing[1].model, 'An explicitly supplied model.');
  assert.equal(draft.speaking[2].prompt, 'Ways to make streets safer.');
  assert.ok(warnings.some((warning) => warning.includes('chưa có đáp án')));
  assert.ok(warnings.some((warning) => warning.includes('âm thanh')));
});

test('reads OCR-style inline options, table answer keys and globally numbered Reading', () => {
  const text = `PHẦN II. ĐỌC HIỂU\nPASSAGE I — Questions 36–45\nThe afternoon workshop is in room three.\n36 | Where is the workshop? Ａ．Room 1 Ｂ．Room 2 Ｃ．Room 3 Ｄ．Room 4\nCâu 37: When does the class begin?\nA | At three\nB | At four\nC | At five\nD | At six\nĐáp án: B\nGiải thích: It begins at four.\nDạng câu: chi tiết`;
  const { draft } = parseExamText(text, 'READING ANSWER KEY\nQuestion | 36 | 37\nAnswer | C | B', 'OCR document');
  const [first, second] = draft.reading[0].questions;
  assert.equal(draft.title, 'OCR document');
  assert.equal(draft.reading[0].text, 'The afternoon workshop is in room three.');
  assert.deepEqual(first.options, ['Room 1', 'Room 2', 'Room 3', 'Room 4']);
  assert.equal(first.answer, 2);
  assert.equal(second.answer, 1);
  assert.equal(second.explanation, 'It begins at four.');
  assert.equal(second.tag, 'chi tiết');
});

test('does not guess ambiguous keys, missing questions, or unsupported audio links', () => {
  const text = `Listening\nAnnouncement 1\nTranscript: Please wait here.\nAudio: javascript:alert(1)\n${choice(1)}\nReading\nPASSAGE 1\nA passage.\n${choice(2)}`;
  const unknown = parseExamText(text, '1. D\n2. C');
  assert.equal(unknown.draft.listening[0].questions[0].answer, -1);
  assert.equal(unknown.draft.reading[0].questions[0].prompt, '');
  assert.equal(unknown.draft.reading[0].questions[1].answer, -1);
  assert.equal(unknown.draft.listening[0].audio, '');
  assert.ok(unknown.warnings.some((item) => item.includes('chưa có nhãn')));
  assert.ok(unknown.warnings.some((item) => item.includes('chưa hợp lệ')));

  const conflict = parseExamText(text, 'Đáp án Nghe: 1. A 1. B\nĐáp án Đọc: 2. D');
  assert.equal(conflict.draft.listening[0].questions[0].answer, -1);
  assert.equal(conflict.draft.reading[0].questions[1].answer, 3);
  assert.ok(conflict.warnings.some((item) => item.includes('mâu thuẫn')));
});

test('retains a separate skill section when a key follows Listening', () => {
  const { draft } = parseExamText(`LISTENING\n${choice(1)}\nLISTENING ANSWER KEY: 1-D\nREADING\nPASSAGE 1\nRead the paragraph.\n${choice(1)}\nREADING ANSWER KEY: 1-A`);
  assert.equal(draft.listening[0].questions[0].answer, 3);
  assert.equal(draft.reading[0].questions[0].answer, 0);
});

test('supports globally numbered answer sheets when Reading questions restart at 1', () => {
  const text = `READING\nPASSAGE 1\nFirst passage.\n${choices(1, 10)}\nPASSAGE 4\nLast passage.\n${choices(31, 40)}`;
  const { draft } = parseExamText(text, 'READING ANSWER KEY: 36-A 71-C 75-B');
  assert.equal(draft.reading[0].questions[0].answer, 0);
  assert.equal(draft.reading[3].questions[5].answer, 2);
  assert.equal(draft.reading[3].questions[9].answer, 1);
});
