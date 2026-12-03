import assert from 'node:assert/strict';
import test from 'node:test';
import type { Grade, OpenFeedback } from '../content/types';
import { studyDrill } from '../src/study-plan';

const objective = (answers: [string, number | null][]): Grade => ({
  kind: 'objective', score: 0, correct: 0, total: answers.length, transcripts: {},
  items: answers.map(([tag, given], index) => ({ id: `q-${index + 1}`, groupId: 'p-1', given, answer: 0, explanation: 'Evidence', tag, study: 'Tìm tín hiệu trong bài.' })),
});

const task = (props: Partial<OpenFeedback> = {}): OpenFeedback => ({
  id: 'task', words: 145, minimum: 120, score: 6.5, criteria: [], corrections: [], reviewCues: [], tips: [], model: '', ...props,
});

test('targets incorrect answers and distinguishes blanks from evidence of a weak question type', () => {
  const drill = studyDrill('listening', objective([['Chi tiết', 1], ['Suy luận', null], ['Chi tiết', 2], ['Suy luận', null], ['Suy luận', null]]));
  assert.match(drill.title, /chi tiết/);
  assert.match(drill.evidence, /câu 1, 3/);
  assert.deepEqual(drill.review, { id: 'q-1', label: 'Mở câu 1' });
  const blank = studyDrill('reading', objective([['Ý chính', null]]));
  assert.match(blank.title, /bỏ trống/);
  assert.match(blank.action, /90 giây/);
});

test('turns the weaker writing task into a real rewrite exercise', () => {
  const drill = studyDrill('writing', { kind: 'open', score: 4, items: [task(), task({ id: 'essay', score: 2, minimum: 250, words: 74 })] });
  assert.match(drill.evidence, /Bài viết 2 có 74\/250/);
  assert.match(drill.action, /hai đoạn thân bài/);
  assert.equal(drill.review?.id, 'essay');
});

test('uses the actual flagged pronunciation word and target sound', () => {
  const drill = studyDrill('speaking', { kind: 'open', score: 6, items: [task({ speech: {
    duration: 60, voiced: 50, longestPause: 2, pauses: 4, spokenWords: 120, wordsPerMinute: 120, score: 8, advice: [],
    pronunciation: { score: 6, checked: 50, words: [{ word: 'float', start: 2, end: 2.4, score: 3, expected: 'l' }] },
  } })] });
  assert.match(drill.evidence, /float.*\/l\//);
  assert.match(drill.action, /Nghe mẫu chậm/);
});
