import assert from 'node:assert/strict';
import test from 'node:test';
import { createExamImportHandler } from '../api/exam-import.ts';
import type { AccountRole } from '../content/account.ts';
import { groundExamImport } from '../server/exam-import.ts';

const source = 'READING\nPassage 1\nThe meeting took place on Thursday.\n1. When was the meeting?\nA. Monday\nB. Tuesday\nC. Thursday\nD. Friday';
const candidate = {
  title: 'Invented book', topic: 'Work', level: 'Bậc 3–5', reading: [{
    title: 'Passage 1', text: 'The meeting took place on Thursday.', questions: [{
      prompt: 'When was the meeting?', options: ['Monday', 'Tuesday', 'Thursday', 'Friday'], answer: 2, explanation: 'The solution is in an invented passage.', tag: 'Chi tiết',
    }, { prompt: 'How many workers attended?', options: ['One', 'Two', 'Three', 'Four'], answer: 0 }],
  }],
};

test('model text must match the document, with unproven answers and explanations left blank', () => {
  const { draft, warnings } = groundExamImport(candidate, { text: source, title: 'Đề họp' });
  assert.equal(draft.title, 'Đề họp');
  assert.equal(draft.reading[0].questions[0].answer, -1);
  assert.equal(draft.reading[0].questions[0].explanation, '');
  assert.equal(draft.reading[0].questions[1].prompt, '');
  assert.ok(warnings.some((warning) => warning.includes('chưa có đáp án')));
});

test('the cloud importer requires a same-origin editor or admin and never publishes', async () => {
  let calls = 0;
  let reservations = 0;
  const site = 'https://vstep.example';
  const api = createExamImportHandler({
    userFor: async (request) => {
      const role = request.headers.get('x-test-role') as AccountRole | null;
      return role && { id: 'import-test', username: 'import-test', role };
    },
    modelFor: () => async () => { calls++; return candidate; },
    reserve: async () => { reservations++; },
  });
  const request = (role?: AccountRole, origin = site, body = source) => api.fetch(new Request(`${site}/api/exam-import`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(role && { 'x-test-role': role }) },
    body: JSON.stringify({ text: body }),
  }));
  assert.equal((await request(undefined)).status, 401);
  assert.equal((await request('learner')).status, 403);
  assert.equal((await request('editor', 'https://unrelated.example')).status, 403);
  assert.equal((await request('editor', site, 'x'.repeat(110_001))).status, 413);
  assert.equal(calls, 0);
  assert.equal(reservations, 0);
  const result = await request('editor');
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.draft.reading[0].questions[0].prompt, 'When was the meeting?');
  assert.equal(data.draft.id, undefined);
  assert.equal(calls, 1);
  assert.equal(reservations, 1);
});
