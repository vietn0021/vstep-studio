import assert from 'node:assert/strict';
import test from 'node:test';
import { createAccountHandler } from '../api/account.ts';
import type { AccountState } from '../content/account.ts';
import { calendarDate, vietnamDay } from '../content/calendar.ts';
import type { Grade, Skill } from '../content/types.ts';
import { createAccounts, type AccountStorage } from '../server/accounts.ts';

const origin = 'https://vstep.example';
const url = `${origin}/api/account`;
const password = 'study-example-34';
const grade: Grade = { kind: 'objective', score: 7.5, correct: 30, total: 40, items: [], transcripts: {} };
const post = (action: string, username?: string, pass = password, cookie?: string, site = origin) =>
  new Request(url, { method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify({ action, username, password: pass }) });
const get = (cookie?: string, query = '') => new Request(url + query, { headers: cookie ? { Cookie: cookie } : undefined });

function fixture() {
  const values = new Map<string, { etag: string; body: string }>();
  let version = 0;
  let conflicts = 0;
  const storage: AccountStorage = {
    async read(path) {
      return values.get(path) ?? null;
    },
    async write(path, body, options) {
      if (values.get(path)?.etag !== options?.ifMatch) {
        conflicts++;
        return false;
      }
      values.set(path, { etag: String(++version), body });
      return true;
    },
    async remove(path) {
      values.delete(path);
    },
  };
  let time = Date.UTC(2026, 8, 1);
  const service = createAccounts({ storage, secret: 'test-only-4f3ac0f3454f-secret-with-more-than-32-bytes', now: () => time, address: () => '192.0.2.1' });
  return {
    service, values, handler: createAccountHandler(() => service), conflicts: () => conflicts,
    advance: (milliseconds: number) => { time += milliseconds; },
  };
}

function cookieFrom(response: Response) {
  const cookie = response.headers.get('set-cookie');
  assert.ok(cookie);
  return cookie.split(';', 1)[0];
}

async function state(response: Response): Promise<AccountState> {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

test('registers a single identity for a username regardless of case and hashes its password', async () => {
  const { handler, values } = fixture();
  const responses = await Promise.all([handler.fetch(post('register', 'Learner_A')), handler.fetch(post('register', 'learner_a'))]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const created = responses.find((response) => response.ok)!;
  const profile = await state(created);
  assert.equal(profile.user?.username, 'learner_a');
  assert.deepEqual(Object.keys(profile.user ?? {}).sort(), ['id', 'username']);
  const records = [...values.entries()].filter(([path]) => path.includes('/accounts/'));
  assert.equal(records.length, 1);
  const { salt, passwordHash, kdf } = JSON.parse(records[0][1].body);
  assert.equal(Buffer.from(salt, 'base64url').length, 16);
  assert.equal(Buffer.from(passwordHash, 'base64url').length, 64);
  assert.equal(kdf, 'scrypt-v1');
  assert.ok(!records[0][1].body.includes(password));

  const denied = await handler.fetch(post('login', 'LEARNER_A', 'some-wrong-password'));
  assert.equal(denied.status, 401);
  const login = await state(await handler.fetch(post('login', 'LEARNER_A')));
  assert.deepEqual(login.user, profile.user);
});

test('revokes the current cookie at logout and rejects expired or changed signatures', async () => {
  const { handler, advance } = fixture();
  const signup = await handler.fetch(post('register', 'cookie_check'));
  const cookie = cookieFrom(signup);
  assert.match(signup.headers.get('set-cookie') ?? '', /^__Host-vstep_session=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/);
  const otherCookie = cookieFrom(await handler.fetch(post('login', 'cookie_check')));
  const active = await state(await handler.fetch(get(cookie)));
  assert.ok(active.user);

  const lastDot = cookie.lastIndexOf('.');
  const changed = cookie.slice(0, lastDot + 1) + (cookie[lastDot + 1] === 'A' ? 'B' : 'A') + cookie.slice(lastDot + 2);
  assert.equal((await state(await handler.fetch(get(changed)))).user, null);

  const logout = await handler.fetch(post('logout', undefined, '', cookie));
  assert.equal((await state(logout)).user, null);
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/);
  assert.equal((await state(await handler.fetch(get(cookie)))).user, null);
  assert.deepEqual((await state(await handler.fetch(get(otherCookie)))).user, active.user);
  advance(7 * 86_400_000 + 1_000);
  assert.equal((await state(await handler.fetch(get(otherCookie)))).user, null);
});

test('syncs concurrent history across sessions while isolating each account', async () => {
  const { handler, service, conflicts } = fixture();
  const first = await handler.fetch(post('register', 'first_learner'));
  const second = await handler.fetch(post('register', 'second_learner'));
  const firstCookie = cookieFrom(first);
  const secondCookie = cookieFrom(second);
  const user = await service.readSession(get(firstCookie));
  assert.ok(user);
  const anotherSession = cookieFrom(await handler.fetch(post('login', 'first_learner')));
  const attempts = await Promise.all([1, 2, 3, 4].map((examId) => service.saveAttempt(user, {
    examId, skill: 'reading', grade, mode: examId === 3 ? 'exam' : undefined,
  })));
  assert.ok(conflicts() > 0);

  const firstState = await state(await handler.fetch(get(firstCookie)));
  assert.deepEqual(firstState, await state(await handler.fetch(get(anotherSession))));
  assert.deepEqual(new Set(firstState.history.map(({ id }) => id)), new Set(attempts.map(({ id }) => id)));
  assert.equal(firstState.history.find(({ examId }) => examId === 3)?.mode, 'exam');
  assert.ok(!Object.hasOwn(firstState.history.find(({ examId }) => examId === 2)!, 'mode'));
  assert.equal(firstState.progress.length, 4);
  const other = await state(await handler.fetch(get(secondCookie, `?user=${user.id}`)));
  assert.equal(other.user?.username, 'second_learner');
  assert.deepEqual(other.history, []);
  assert.deepEqual(other.progress, []);
  assert.deepEqual(await state(await handler.fetch(get(undefined, `?user=${user.id}`))), { user: null, history: [], progress: [] });
});

test('retains progress for older exam–skill pairs after limiting detailed history to 40', async () => {
  const { handler, service, advance } = fixture();
  const cookie = cookieFrom(await handler.fetch(post('register', 'regular')));
  const user = await service.readSession(get(cookie));
  assert.ok(user);
  const skills: Skill[] = ['reading', 'listening'];
  for (let i = 0; i < 42; i++) {
    await service.saveAttempt(user, { examId: i % 21 + 1, skill: skills[Math.floor(i / 21)], grade });
    advance(1);
  }
  await service.saveAttempt(user, { examId: 2, skill: 'reading', grade: { ...grade, score: 9 } });
  const current = await state(await handler.fetch(get(cookie)));
  assert.equal(current.history.length, 40);
  assert.equal(current.progress.length, 42);
  assert.ok(!current.history.some(({ examId, skill }) => examId === 1 && skill === 'reading'));
  assert.ok(current.progress.some(({ examId, skill }) => examId === 1 && skill === 'reading'));
  assert.deepEqual(current.progress.filter(({ examId, skill }) => examId === 2 && skill === 'reading').map(({ score }) => score), [9]);
});

test('retains the first submitted result for each skill in a full exam', async () => {
  const { handler, service } = fixture();
  const cookie = cookieFrom(await handler.fetch(post('register', 'full_exam_learner')));
  const user = await service.readSession(get(cookie));
  assert.ok(user);
  const fullExamId = '123e4567-e89b-42d3-a456-426614174000';
  const attempt = { examId: 1, skill: 'reading' as const, grade, mode: 'exam' as const, fullExamId };
  const first = await service.saveAttempt(user, attempt);
  const duplicate = await service.saveAttempt(user, { ...attempt, grade: { ...grade, score: 10 } });
  const second = await service.saveAttempt(user, { ...attempt, skill: 'listening' });
  assert.deepEqual(first, duplicate);
  const { history } = await state(await handler.fetch(get(cookie)));
  assert.deepEqual(new Set(history.map(({ id }) => id)), new Set([first.id, second.id]));
  assert.ok(history.every((entry) => entry.fullExamId === fullExamId));
});

test('preserves a completed run for the signed-in chart after its detailed grades roll off', async () => {
  const { handler, service, advance } = fixture();
  const cookie = cookieFrom(await handler.fetch(post('register', 'progress_learner')));
  const user = await service.readSession(get(cookie));
  assert.ok(user);
  const fullExamId = '123e4567-e89b-42d3-a456-426614174000';
  const parts: Skill[] = ['listening', 'reading', 'writing', 'speaking'];
  for (const skill of parts.slice(0, 3)) await service.saveAttempt(user, { examId: 1, skill, fullExamId, grade, mode: 'exam' });
  assert.equal((await service.state(user)).fullExams, undefined);
  advance(1);
  const final = await service.saveAttempt(user, { examId: 1, skill: 'speaking', fullExamId, grade, mode: 'exam' });
  for (let i = 0; i < 40; i++) {
    advance(1);
    await service.saveAttempt(user, { examId: 2, skill: 'reading', grade });
  }
  const nextCookie = cookieFrom(await handler.fetch(post('login', 'progress_learner')));
  const profile = await state(await handler.fetch(get(nextCookie)));
  assert.ok(profile.history.every((attempt) => !attempt.fullExamId));
  assert.deepEqual(profile.fullExams, [{ examId: 1, fullExamId, date: final.date, scores: parts.map((skill) => ({ skill, score: grade.score })) }]);
  assert.equal((await state(await handler.fetch(get()))).fullExams, undefined);
});

test('syncs a private target, deadline, and daily minutes across sessions and concurrent updates', async () => {
  const { handler, service } = fixture();
  const signup = await handler.fetch(post('register', 'goal_learner'));
  const cookie = cookieFrom(signup);
  const url = get(cookie).url;
  const change = (target: unknown, session = '', targetDate?: unknown, dailyStudyMinutes?: unknown) => handler.fetch(new Request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: new URL(url).origin, Cookie: session },
    body: JSON.stringify({ action: 'set-target', target, targetDate, dailyStudyMinutes }),
  }));
  const today = vietnamDay(Date.now());
  const date = (day: number) => calendarDate(day).toISOString().slice(0, 10);
  const deadline = date(today + 22);
  assert.equal((await change('B2')).status, 401);
  assert.equal((await change(undefined, '', undefined, 30)).status, 401);
  assert.equal((await change('A2', cookie)).status, 400);
  assert.equal((await change(undefined, cookie)).status, 400);
  assert.equal((await change(undefined, cookie, null, 30)).status, 400);
  const timeOnly = await state(await change(undefined, cookie, undefined, 30));
  assert.equal(timeOnly.target, undefined);
  assert.equal(timeOnly.dailyStudyMinutes, 30);
  const legacy = await state(await change('B2', cookie));
  assert.equal(legacy.target, 'B2');
  assert.equal(legacy.targetDate, undefined);
  assert.equal(legacy.dailyStudyMinutes, 30);
  for (const invalid of [123, '12/26/2026', '2099-02-29', date(today - 1)]) {
    assert.equal((await change('B2', cookie, invalid)).status, 400);
  }
  for (const invalid of [null, '30', 0, 1, 1.5, 1441, {}]) {
    assert.equal((await change('B2', cookie, undefined, invalid)).status, 400);
  }
  assert.equal((await change(null, cookie, deadline)).status, 400);
  const scheduled = await state(await change('B2', cookie, deadline));
  assert.equal(scheduled.targetDate, deadline);
  assert.equal(scheduled.dailyStudyMinutes, 30);
  const user = await service.readSession(get(cookie));
  assert.ok(user);
  await Promise.all([change('C1', cookie, undefined, 45).then(state), service.saveAttempt(user, { examId: 1, skill: 'reading', grade })]);
  const secondSession = cookieFrom(await handler.fetch(post('login', 'goal_learner')));
  const profile = await state(await handler.fetch(get(secondSession)));
  assert.equal(profile.target, 'C1');
  assert.equal(profile.targetDate, deadline);
  assert.equal(profile.dailyStudyMinutes, 45);
  assert.equal(profile.history.length, 1);
  const guest = await state(await handler.fetch(get()));
  assert.equal(guest.target, undefined);
  assert.equal(guest.targetDate, undefined);
  assert.equal(guest.dailyStudyMinutes, undefined);
  const cleared = await state(await change('C1', secondSession, null));
  assert.equal(cleared.target, 'C1');
  assert.equal(cleared.targetDate, undefined);
  assert.equal(cleared.dailyStudyMinutes, 45);
  await Promise.all([
    change('B1', cookie, date(today)).then(state),
    change(undefined, secondSession, undefined, 2).then(state),
  ]);
  const changed = await state(await handler.fetch(get(cookie)));
  assert.equal(changed.target, 'B1');
  assert.equal(changed.targetDate, date(today));
  assert.equal(changed.dailyStudyMinutes, 2);
  const reset = await state(await change(null, secondSession));
  assert.equal(reset.target, undefined);
  assert.equal(reset.targetDate, undefined);
  assert.equal(reset.dailyStudyMinutes, 2);
  assert.equal((await state(await handler.fetch(get(cookie)))).history.length, 1);
});

test('limits repeated credential requests for a short window and permits later attempts', async () => {
  const { handler, advance } = fixture();
  for (let i = 0; i < 8; i++) assert.equal((await handler.fetch(post('login', i % 2 ? 'ABSENT' : 'absent'))).status, 401);
  const blocked = await handler.fetch(post('login', 'absent'));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '300');
  assert.equal((await handler.fetch(post('login', 'another_user'))).status, 401);
  advance(300_001);
  assert.equal((await handler.fetch(post('login', 'absent'))).status, 401);
});

test('rejects cross-origin writes and fails closed when authentication storage is missing', async () => {
  const { handler } = fixture();
  assert.equal((await handler.fetch(post('register', 'foreign', password, undefined, 'https://other.example'))).status, 403);
  assert.equal((await handler.fetch(new Request(url, { method: 'POST', body: '{}' }))).status, 403);
  assert.equal((await handler.fetch(post('login', 'a', 'short'))).status, 400);
  assert.equal((await handler.fetch(new Request(url, { method: 'PATCH' }))).status, 405);

  const offline = createAccountHandler(() => undefined);
  assert.equal((await offline.fetch(post('register', 'unavailable'))).status, 503);
  assert.deepEqual(await state(await offline.fetch(get())), { user: null, history: [], progress: [] });
});
