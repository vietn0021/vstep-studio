import assert from 'node:assert/strict';
import test from 'node:test';
import study from '../api/study';
import { getReading } from '../content/exams';
import { getListening } from '../content/listening';
import { skills, type ExamSkill, type ExamSummary, type Grade, type Skill, type SpeechMetrics } from '../content/types';

const url = 'http://localhost/api/study';

function submit(exam: number, skill: Skill, answers: Record<string, unknown>, speech?: Record<string, SpeechMetrics>) {
  return study.fetch(new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ exam, skill, answers, speech }),
  }));
}

async function readJson<T>(response: Response): Promise<T> {
  assert.equal(response.status, 200);
  return response.json();
}

async function getExercise(exam: number, skill: Skill): Promise<ExamSkill> {
  const response = await study.fetch(new Request(`${url}?exam=${exam}&skill=${skill}`));
  return readJson<ExamSkill>(response);
}

test('returns 40 available exams and all four practice formats', async () => {
  const catalog = await readJson<ExamSummary[]>(await study.fetch(new Request(url)));
  assert.deepEqual(catalog.map(({ id }) => id), Array.from({ length: 40 }, (_, i) => i + 1));

  for (const exam of catalog) {
    assert.ok(exam.title && exam.topic && exam.level);
    for (const skill of skills) {
      const exercise = await getExercise(exam.id, skill);
      assert.equal(exercise.exam.id, exam.id);
      assert.equal(exercise.skill, skill);
      assert.ok(!Object.hasOwn(exercise, 'transcripts'));

      if (exercise.skill === 'listening' || exercise.skill === 'reading') {
        const questionCounts = exercise.skill === 'listening'
          ? [1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 5, 5, 5]
          : [10, 10, 10, 10];
        assert.deepEqual(exercise.groups.map(({ questions }) => questions.length), questionCounts);
        const questions = exercise.groups.flatMap((group) => {
          if (exercise.skill === 'listening') {
            assert.equal(group.text, '');
            assert.equal(group.audio, `/audio/${group.id}.mp3?v=2`);
          } else {
            assert.ok(group.text.trim().length > 0);
          }
          return group.questions;
        });
        assert.equal(new Set(questions.map(({ id }) => id)).size, questions.length);
        for (const question of questions) {
          assert.equal(new Set(question.options).size, 4);
          assert.ok(!Object.hasOwn(question, 'answer'));
          assert.ok(!Object.hasOwn(question, 'explanation'));
        }
      } else if ('tasks' in exercise) {
        assert.equal(exercise.tasks.length, exercise.skill === 'writing' ? 2 : 3);
        assert.equal(new Set(exercise.tasks.map(({ id }) => id)).size, exercise.tasks.length);
        for (const task of exercise.tasks) {
          assert.ok(!Object.hasOwn(task, 'model'));
          assert.ok(!Object.hasOwn(task, 'tips'));
        }
      }
    }
  }
});

test('grades correct, incorrect and unanswered listening questions and unlocks transcripts', async () => {
  const groups = getListening(1);
  const [right, wrong, blank] = groups.flatMap(({ questions }) => questions);
  const wrongChoice = (wrong.answer + 1) % wrong.options.length;
  const response = await submit(1, 'listening', { [right.id]: right.answer, [wrong.id]: wrongChoice });
  const result = await readJson<Grade>(response);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(result.kind, 'objective');
  assert.equal(result.total, 35);
  assert.equal(result.correct, 1);
  assert.equal(result.score, 0.3);
  assert.deepEqual(result.transcripts, Object.fromEntries(groups.map(({ id, text }) => [id, text])));

  const byId = new Map(result.items.map((item) => [item.id, item]));
  assert.equal(byId.get(right.id)?.given, right.answer);
  assert.equal(byId.get(wrong.id)?.given, wrongChoice);
  assert.equal(byId.get(wrong.id)?.answer, wrong.answer);
  assert.equal(byId.get(wrong.id)?.explanation, wrong.explanation);
  assert.ok(byId.get(wrong.id)?.study);
  assert.equal(byId.get(blank.id)?.given, null);
  assert.ok(byId.get(blank.id)?.study);
});

test('grades all correct reading answers on the 10-point scale', async () => {
  const answers = Object.fromEntries(getReading(30).flatMap(({ questions }) => questions.map(({ id, answer }) => [id, answer])));
  const result = await readJson<Grade>(await submit(30, 'reading', answers));
  assert.equal(result.kind, 'objective');
  assert.equal(result.correct, 40);
  assert.equal(result.total, 40);
  assert.equal(result.score, 10);
  assert.deepEqual(result.transcripts, {});
});

test('highlights a writing correction and returns criterion feedback and samples', async () => {
  const exercise = await getExercise(1, 'writing');
  assert.ok('tasks' in exercise);
  const [email, essay] = exercise.tasks;
  const result = await readJson<Grade>(await submit(1, 'writing', { [essay.id]: 'I am agree because this example would help my community.' }));
  assert.equal(result.kind, 'open');
  assert.equal(result.items.length, 2);
  const [emailFeedback, essayFeedback] = result.items;
  assert.equal(emailFeedback.id, email.id);
  assert.equal(emailFeedback.score, 0);
  assert.equal(essayFeedback.id, essay.id);
  assert.equal(essayFeedback.criteria.length, 4);
  assert.equal(essayFeedback.corrections[0].original, 'I am agree');
  assert.equal(essayFeedback.corrections[0].revision, 'I agree');
  assert.ok(essayFeedback.corrections[0].lesson && essayFeedback.tips.length && essayFeedback.model);
});

test('accepts a typed speaking transcript', async () => {
  const exercise = await getExercise(30, 'speaking');
  assert.ok('tasks' in exercise);
  const text = 'First I would compare the options. For example, one popular choice might cost more.';
  const result = await readJson<Grade>(await submit(30, 'speaking', { [exercise.tasks[0].id]: text }));
  assert.equal(result.kind, 'open');
  assert.equal(result.items.length, 3);
  assert.equal(result.items[0].words, 14);
  assert.ok(result.items[0].score > 0);
  assert.ok(result.items[0].model);
  assert.equal(result.items[1].words, 0);
});

test('scores speaking rhythm from the audio metrics and checks the task with the transcript', async () => {
  const exercise = await getExercise(1, 'speaking');
  assert.ok('tasks' in exercise);
  const id = exercise.tasks[0].id;
  const text = 'I try to use the bus every day because it is cheaper than driving. For example, I can read a book on my way home instead of looking for parking.';
  const recording = { duration: 18, voiced: 14, longestPause: 1.6, pauses: 2, spokenWords: 36 };
  const result = await readJson<Grade>(await submit(1, 'speaking', { [id]: text }, { [id]: recording }));
  assert.equal(result.kind, 'open');
  assert.equal(result.items[0].speech?.wordsPerMinute, 120);
  assert.ok(result.items[0].speech?.advice.length);
  assert.equal(result.items[0].response, text);
  assert.equal(result.items[1].speech, undefined);
  assert.equal((await submit(1, 'speaking', { [id]: text }, { [id]: { ...recording, voiced: 19 } })).status, 400);
});

test('adds pronunciation and intonation to the speaking grade with timestamped word feedback', async () => {
  const exercise = await getExercise(1, 'speaking');
  assert.ok('tasks' in exercise);
  const id = exercise.tasks[0].id;
  const text = 'I think this is an enjoyable and practical way to develop local transport.';
  const word = { word: 'practical', score: 4.2, start: 4, end: 4.7, expected: 'æ', heard: 'ɛ' };
  const review = { score: 8.3, checked: 13, words: [word], intonation: {
    score: 7.1, range: 4.9, advice: ['Nhấn nhẹ từ mang ý chính.'], moments: [{ start: 3, end: 6, tip: 'Thử thay đổi cao độ ở từ khóa.' }],
  } };
  const recording = { duration: 9, voiced: 6, longestPause: 1, pauses: 1, spokenWords: 13 };
  const result = await readJson<Grade>(await submit(1, 'speaking', { [id]: text }, { [id]: { ...recording, pronunciation: review } }));
  assert.equal(result.kind, 'open');
  assert.deepEqual(result.items[0].speech?.pronunciation, review);
  const weaker = await readJson<Grade>(await submit(1, 'speaking', { [id]: text }, { [id]: { ...recording, pronunciation: { ...review, score: 1 } } }));
  assert.ok(result.score > weaker.score);
  const invalid = await submit(1, 'speaking', { [id]: text }, { [id]: { ...recording, pronunciation: { ...review, words: [{ ...word, end: 20 }] } } });
  assert.equal(invalid.status, 400);
});

test('rejects malformed requests, unknown exercises and invalid answers', async () => {
  const malformed = await study.fetch(new Request(url, { method: 'POST', body: '{' }));
  assert.equal(malformed.status, 400);
  assert.equal((await study.fetch(new Request(`${url}?exam=41&skill=reading`))).status, 404);
  assert.equal((await study.fetch(new Request(`${url}?exam=1&skill=grammar`))).status, 400);
  const forbidden = await study.fetch(new Request(url, { method: 'DELETE' }));
  assert.equal(forbidden.status, 405);
  assert.equal(forbidden.headers.get('allow'), 'GET, POST');
  assert.equal((await submit(0, 'listening', {})).status, 404);
  assert.equal((await submit(1, 'listening', { unknown: 0 })).status, 400);
  const [{ id }] = getListening(1)[0].questions;
  assert.equal((await submit(1, 'listening', { [id]: 4 })).status, 400);
  const writing = await getExercise(1, 'writing');
  assert.ok('tasks' in writing);
  assert.equal((await submit(1, 'writing', { [writing.tasks[0].id]: 'a'.repeat(6501) })).status, 400);
});
