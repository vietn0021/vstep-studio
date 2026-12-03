import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdminExamHandler } from '../api/admin-exams.ts';
import { createStudyHandler } from '../api/study.ts';
import type { AccountRole } from '../content/account.ts';
import { adminExamRequestLimit, type ExamDraft, type ManagedExam } from '../content/admin-exams.ts';
import type { AccountStorage } from '../server/accounts.ts';
import { createExamStore, ExamStoreError } from '../server/exam-store.ts';

const site = 'https://vstep.example';
const localAudio = '/api/exam-audio?file=dca2dddd-7f75-43d4-ad9e-bb6ef36e1234.wav';
const accountId = '562198a1-4cc9-4a63-8b1e-661fa5bfacef';

function fixture(validateLocalAudio?: (source: string) => Promise<boolean>) {
  const contents = new Map<string, { body: string; etag: string }>();
  let version = 0;
  const storage: AccountStorage = {
    async read(path) { return contents.get(path) ?? null; },
    async write(path, body, options) {
      if (contents.get(path)?.etag !== options?.ifMatch) return false;
      contents.set(path, { body, etag: String(++version) });
      return true;
    },
    async remove(path) { contents.delete(path); },
  };
  const store = createExamStore(storage, validateLocalAudio);
  const admin = createAdminExamHandler({
    storeFor: () => store,
    userFor: async (request) => {
      const role = request.headers.get('x-test-role') as AccountRole | null;
      return role && { id: accountId, username: 'tester', role };
    },
  });
  const study = createStudyHandler(() => store);
  return { store, admin, study };
}

function adminRequest(role?: AccountRole, body?: unknown, query = '', origin = site) {
  const headers = new Headers(role ? { 'x-test-role': role } : {});
  if (body === undefined) return new Request(`${site}/api/admin-exams${query}`, { headers });
  headers.set('Origin', origin);
  headers.set('Content-Type', 'application/json');
  return new Request(`${site}/api/admin-exams${query}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

const studyGet = (query = '') => new Request(`${site}/api/study${query}`);
const studyPost = (exam: number, skill: string, answers: Record<string, unknown>) =>
  new Request(`${site}/api/study`, { method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json' }, body: JSON.stringify({ exam, skill, answers }) });

function example(): ExamDraft {
  const groups = (counts: number[]) => counts.map((count, index) => ({
    title: `Section ${index + 1}`, text: 'The interview started at three.', questions: Array.from({ length: count }, () => ({
      prompt: 'When did it start?', options: ['At three', 'At nine', 'At midnight', 'At half past two'], answer: 0,
      explanation: 'The interview started at three.', tag: 'chi tiết',
    })),
  }));
  const tasks = (minimums: number[]) => minimums.map((minimum, index) => ({
    title: `Task ${index + 1}`, prompt: 'Describe how you prepare for an interview.', cues: ['Preparation'], tips: ['Give an example.'],
    model: 'I always arrive early.', minimum,
  }));
  return {
    title: 'Interview Day', topic: 'Work', level: 'Bậc 3–5',
    listening: groups([1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 5, 5, 5]).map((group) => ({ ...group, audio: localAudio })),
    reading: groups([10, 10, 10, 10]), writing: tasks([120, 250]), speaking: tasks([35, 60, 85]),
  };
}

async function returnedExam(response: Response, status = 200): Promise<ManagedExam> {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  return (await response.json()).exam;
}

test('authorizes same-origin draft creation and keeps drafts private until an admin publishes', async () => {
  const { admin, study } = fixture();
  assert.equal((await admin.fetch(adminRequest())).status, 401);
  assert.equal((await admin.fetch(adminRequest('learner'))).status, 403);
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'save', content: {} }, '', 'https://unrelated.example'))).status, 403);
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'save', content: { title: 'a'.repeat(adminExamRequestLimit) } }))).status, 413);

  const draft = await returnedExam(await admin.fetch(adminRequest('editor', { action: 'save', content: { title: 'Draft' } })), 201);
  assert.equal(draft.id, 41);
  assert.equal(draft.status, 'draft');
  const listed = (await (await admin.fetch(adminRequest('editor'))).json()).exams;
  assert.equal(listed[0].id, draft.id);
  assert.equal(Object.hasOwn(listed[0], 'content'), false);
  assert.equal((await returnedExam(await admin.fetch(adminRequest('editor', undefined, '?id=41')))).content.title, 'Draft');
  assert.equal((await study.fetch(studyGet('?exam=41'))).status, 404);
  assert.equal((await study.fetch(studyPost(41, 'listening', {}))).status, 404);
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'publish', id: 41, revision: draft.revision }))).status, 403);
  assert.equal((await admin.fetch(adminRequest('admin', { action: 'publish', id: 41, revision: draft.revision }))).status, 422);

  const invalid = example();
  invalid.listening[0].audio = 'javascript:alert(1)';
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'save', id: 41, revision: draft.revision, content: invalid }))).status, 400);
  invalid.listening[0].audio = 'https://user:secret@example.com/track.mp3';
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'save', id: 41, revision: draft.revision, content: invalid }))).status, 400);

  const edited = await returnedExam(await admin.fetch(adminRequest('editor', { action: 'save', id: 41, revision: draft.revision, content: example() })));
  assert.notEqual(edited.revision, draft.revision);
  assert.equal((await admin.fetch(adminRequest('editor', { action: 'save', id: 41, revision: draft.revision, content: example() }))).status, 409);
});

test('keeps public views free of answer keys and supports immutable archived exams by ID', async () => {
  const { admin, study, store } = fixture();
  const draft = await returnedExam(await admin.fetch(adminRequest('editor', { action: 'save', content: example() })), 201);
  assert.equal(await store.hasPublishedAudio(localAudio), false);
  const change = (action: string, revision: string, content?: unknown) => admin.fetch(adminRequest('admin', { action, id: draft.id, revision, content }));
  const published = await returnedExam(await change('publish', draft.revision));
  assert.equal(published.status, 'published');
  assert.equal(await store.hasPublishedAudio(localAudio), true);
  assert.equal(await store.hasPublishedAudio(`${localAudio}&other=1`), false);
  assert.equal((await change('save', published.revision, { ...example(), title: 'Edited title' })).status, 409);

  const list = await (await study.fetch(studyGet())).json();
  assert.equal(list.length, 41);
  assert.deepEqual(list[40], { id: 41, title: 'Interview Day', topic: 'Work', level: 'Bậc 3–5' });
  const listening = await (await study.fetch(studyGet('?exam=41&skill=listening'))).json();
  assert.equal(listening.groups.flatMap(({ questions }: { questions: unknown[] }) => questions).length, 35);
  assert.equal(listening.groups[0].text, '');
  assert.equal(listening.groups[0].audio, localAudio);
  assert.deepEqual(listening.groups[0].questions[0], { id: 'l-41-1-1', prompt: 'When did it start?', options: ['At three', 'At nine', 'At midnight', 'At half past two'], tag: 'chi tiết' });
  const writing = await (await study.fetch(studyGet('?exam=41&skill=writing'))).json();
  assert.deepEqual(Object.keys(writing.tasks[0]).sort(), ['cues', 'id', 'minimum', 'prompt', 'title']);

  assert.equal((await study.fetch(studyPost(41, 'listening', { 'l-41-invalid': 0 }))).status, 400);
  const grade = await (await study.fetch(studyPost(41, 'listening', { 'l-41-1-1': 0 }))).json();
  assert.equal(grade.correct, 1);
  assert.equal(grade.items[0].explanation, 'The interview started at three.');
  assert.equal(grade.transcripts['l-41-1'], 'The interview started at three.');

  const archived = await returnedExam(await change('archive', published.revision));
  assert.equal(archived.status, 'archived');
  assert.deepEqual(archived.content, published.content);
  assert.equal(await store.hasPublishedAudio(localAudio), true);
  assert.equal((await (await study.fetch(studyGet())).json()).length, 40);
  assert.deepEqual(await (await study.fetch(studyGet('?exam=41'))).json(), list[40]);
  assert.deepEqual(await (await study.fetch(studyGet('?exam=41&skill=listening'))).json(), listening);
  assert.deepEqual(await (await study.fetch(studyPost(41, 'listening', { 'l-41-1-1': 0 }))).json(), grade);
  const restored = await returnedExam(await change('restore', archived.revision));
  assert.deepEqual(restored.content, published.content);
  assert.equal(restored.status, 'published');
});

test('publishes a complete source exam with an answer key and audio even without supplementary teaching notes', async () => {
  const { admin, study } = fixture();
  const content = example();
  for (const group of [...content.listening, ...content.reading]) {
    if (group.audio) group.text = '';
    for (const question of group.questions) Object.assign(question, { explanation: '', tag: '' });
  }
  for (const task of [...content.writing, ...content.speaking]) Object.assign(task, { model: '', cues: [], tips: [] });
  const first = content.listening[0].questions[0];
  first.answer = -1;
  const draft = await returnedExam(await admin.fetch(adminRequest('editor', { action: 'save', content })), 201);
  const publish = (revision: string) => admin.fetch(adminRequest('admin', { action: 'publish', id: draft.id, revision }));
  assert.equal((await publish(draft.revision)).status, 422);
  first.answer = 0;
  const updated = await returnedExam(await admin.fetch(adminRequest('editor', { action: 'save', id: draft.id, revision: draft.revision, content })));
  assert.equal((await returnedExam(await publish(updated.revision))).status, 'published');
  const grade = await (await study.fetch(studyPost(draft.id, 'listening', { 'l-41-1-1': 0 }))).json();
  assert.equal(grade.correct, 1);
  assert.equal(grade.items[0].tag, 'Tổng hợp');
  assert.equal(grade.items[0].explanation, '');
  assert.ok(grade.items[0].study);
  const writing = await (await study.fetch(studyPost(draft.id, 'writing', { 'w-41-1': 'I prepare carefully before an interview.' }))).json();
  assert.equal(writing.items[0].model, '');
  assert.ok(writing.items[0].criteria.length);
});

test('uses distinct IDs and enforces the 50-visible cap across concurrent publishes and restores', async () => {
  const { store } = fixture();
  const content = example();
  const drafts = await Promise.all([store.change({ action: 'save', content }), store.change({ action: 'save', content })]);
  for (let i = 0; i < 9; i++) drafts.push(await store.change({ action: 'save', content }));
  assert.deepEqual(drafts.map(({ id }) => id).sort((a, b) => a - b), Array.from({ length: 11 }, (_, i) => i + 41));
  const first = drafts.slice(0, 9);
  for (const { id, revision } of first) await store.change({ action: 'publish', id, revision });
  const compete = await Promise.allSettled(drafts.slice(9).map(({ id, revision }) => store.change({ action: 'publish', id, revision })));
  const winner = compete.find((result) => result.status === 'fulfilled')?.value;
  const loser = compete.find((result) => result.status === 'rejected')?.reason;
  assert.ok(winner);
  assert.ok(loser instanceof ExamStoreError && loser.status === 409);
  assert.equal((await store.visible()).length, 10);

  const archived = await store.change({ action: 'archive', id: winner.id, revision: winner.revision });
  const unlisted = drafts.find(({ id }) => id !== winner.id && !first.some((item) => item.id === id))!;
  await store.change({ action: 'publish', id: unlisted.id, revision: unlisted.revision });
  await assert.rejects(store.change({ action: 'restore', id: archived.id, revision: archived.revision }), (error) => error instanceof ExamStoreError && error.status === 409);
  assert.equal((await store.visible()).length, 10);
});

test('serves built-in exams even when the custom store fails', async () => {
  const unavailable = createStudyHandler(() => { throw new Error('Store offline'); });
  assert.equal((await (await unavailable.fetch(studyGet())).json()).length, 40);
  assert.equal((await unavailable.fetch(studyGet('?exam=1&skill=reading'))).status, 200);
  assert.equal((await unavailable.fetch(studyPost(1, 'reading', {}))).status, 200);
  assert.equal((await unavailable.fetch(studyGet('?exam=41&skill=reading'))).status, 503);
});

test('checks each distinct uploaded file before publish without fetching external URLs', async () => {
  const checked: string[] = [];
  let exists = false;
  const { store } = fixture(async (source) => { checked.push(source); return exists; });
  const content = example();
  content.listening[0].audio = 'https://audio.example/announcement.mp3';
  const draft = await store.change({ action: 'save', content });
  assert.equal(checked.length, 0);
  const action = { action: 'publish', id: draft.id, revision: draft.revision } as const;
  await assert.rejects(store.change(action), (error) => error instanceof ExamStoreError && error.status === 422);
  assert.deepEqual(checked, [localAudio]);
  assert.equal((await store.find(draft.id, true))?.status, 'draft');
  exists = true;
  assert.equal((await store.change(action)).status, 'published');
  assert.deepEqual(checked, [localAudio, localAudio]);
});
