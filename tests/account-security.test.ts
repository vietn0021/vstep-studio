import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AccountMailKind } from '../content/account.ts';
import { accountPath, createAccounts, emailIndexPath, passwordDigest, type AccountStorage, type StoredAccount } from '../server/accounts.ts';

const origin = 'https://vstep.example';
const password = 'example-original-password';
const replacement = 'example-new-password';
const loginEmail = 'learner@example.test';
const salt = randomBytes(16).toString('base64url');
const passwordHash = await passwordDigest(password, salt);
const request = (cookie?: string, address = 'ip1') => new Request(origin, { headers: { 'X-Testing-Address': address, ...(cookie && { Cookie: cookie }) } });

function fixture() {
  const records = new Map<string, { body: string; etag: string }>();
  let sequence = 0;
  let clock = Date.UTC(2026, 10, 15);
  const outbox: { kind: AccountMailKind; email: string; token: string }[] = [];
  function write(path: string, body: string) {
    records.set(path, { body, etag: String(++sequence) });
  }
  const storage: AccountStorage = {
    async read(path) {
      return records.get(path) ?? null;
    },
    async write(path, body, options) {
      if (records.get(path)?.etag !== options?.ifMatch) return false;
      write(path, body);
      return true;
    },
    async remove(path) {
      records.delete(path);
    },
  };
  const service = createAccounts({
    storage, now: () => clock, address: (input) => input.headers.get('X-Testing-Address')!,
    secret: 'test-only-secret-more-than-32-bytes-for-security',
  });
  async function send(kind: AccountMailKind, email: string, token: string) {
    outbox.push({ kind, email, token });
  }
  function seed(username: string, extra: Partial<StoredAccount> = {}) {
    const record: StoredAccount = { id: randomUUID(), username, salt, passwordHash, kdf: 'scrypt-v1', ...extra };
    write(accountPath(username), JSON.stringify(record));
  }
  function seedVerified(username: string, email: string) {
    seed(username, { email, emailVerified: true });
    const { id } = JSON.parse(records.get(accountPath(username))!.body);
    write(emailIndexPath(email), JSON.stringify({ id, username, claim: 'test-only' }));
  }
  async function login(username: string, current = password) {
    const session = await service.authenticate(request(), 'login', username, current);
    return request(session.cookie.split(';', 1)[0]);
  }
  async function state(session: Request) {
    return service.state(await service.readSession(session));
  }
  return { service, records, login, seed, seedVerified, send, state, outbox, advance: (ms: number) => { clock += ms; } };
}
const expectStatus = (status: number) => ({ status });

test('email is private and cannot log in until its one-time verification is redeemed', async () => {
  const { service, outbox, send, state, records, login } = fixture();
  const signup = await service.authenticate(request(), 'register', 'Learner', password, ' Learner@Example.Test ');
  const session = request(signup.cookie.split(';', 1)[0]);
  const pending = await state(session);
  assert.equal(pending.user?.username, 'learner');
  assert.ok(!Object.hasOwn(pending.user!, 'email'));
  assert.equal(pending.email, loginEmail);
  assert.equal(pending.emailVerified, false);
  await assert.rejects(login(loginEmail), expectStatus(401));
  await assert.rejects(service.requestVerification(session, loginEmail, 'clearly-the-wrong-password', send), expectStatus(401));

  await service.requestVerification(session, ' LEARNER@Example.Test  ', password, send);
  assert.equal(outbox.length, 1);
  const [{ kind, email, token }] = outbox;
  assert.equal(kind, 'verify-email');
  assert.equal(email, loginEmail);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  for (const [path, { body }] of records) {
    assert.ok(!path.includes(token));
    assert.ok(!body.includes(token));
  }
  await service.verifyEmail(request(), token);
  assert.equal((await state(session)).emailVerified, true);
  assert.equal((await state(await login('LEARNER@EXAMPLE.TEST'))).user?.username, 'learner');
  await assert.rejects(service.verifyEmail(request(), token), expectStatus(400));
});

test('concurrent verification claims the email for only one account', async () => {
  const { service, outbox, send, seed, login, state } = fixture();
  seed('first');
  seed('second');
  const first = await login('first');
  const second = await login('second');
  await service.requestVerification(first, loginEmail, password, send);
  await service.requestVerification(second, loginEmail, password, send);
  const results = await Promise.allSettled(outbox.map(({ token }) => service.verifyEmail(request(), token)));
  const successful = results.find((result) => result.status === 'fulfilled');
  assert.ok(successful);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.deepEqual(results.find((result) => result.status === 'rejected')?.reason.status, 409);
  assert.equal((await state(await login(loginEmail))).user?.id, successful.value.id);
});

test('reclaims an abandoned email claim after its challenge expires', async () => {
  const { service, outbox, send, seed, login, records, advance } = fixture();
  seed('first', { email: 'old-unverified@example.test' });
  seed('second');
  const first = await login('first');
  await service.requestVerification(first, loginEmail, password, send);
  assert.equal((await service.state(await service.readSession(first))).email, loginEmail);
  const abandoned: StoredAccount = JSON.parse(records.get(accountPath('first'))!.body);
  const claim = { id: abandoned.id, username: abandoned.username, claim: abandoned.verification!.hash };
  records.set(emailIndexPath(loginEmail), { body: JSON.stringify(claim), etag: 'abandoned' });
  advance(30 * 60_000);
  await service.requestVerification(await login('second'), loginEmail, password, send);
  await service.verifyEmail(request(), outbox[1].token);
  assert.equal((await service.readSession(await login(loginEmail)))?.username, 'second');
  assert.equal(JSON.parse(records.get(accountPath('first'))!.body).verification, undefined);
  await assert.rejects(service.verifyEmail(request(), outbox[0].token), expectStatus(400));
});

test('replacement keeps the old address until verified, then revokes its login and reset link', async () => {
  const { service, outbox, send, seedVerified, login, state } = fixture();
  seedVerified('learner', loginEmail);
  const old = await login(loginEmail);
  await service.requestPasswordReset(request(), loginEmail, send);
  await service.requestVerification(old, 'new@example.test', password, send);
  assert.equal((await state(await login(loginEmail))).email, loginEmail);
  await assert.rejects(login('new@example.test'), expectStatus(401));
  await service.verifyEmail(request(), outbox[1].token);

  assert.equal((await state(old)).email, 'new@example.test');
  assert.equal((await state(await login('new@example.test'))).user?.username, 'learner');
  await assert.rejects(login(loginEmail), expectStatus(401));
  await assert.rejects(service.resetPassword(request(), outbox[0].token, replacement), expectStatus(400));
});

test('forgot is generic; account cooldown crosses IPs; reset is single-use under concurrent requests', async () => {
  const { service, outbox, send, seedVerified, login, state } = fixture();
  seedVerified('learner', loginEmail);
  const old = await login(loginEmail);
  assert.equal(await service.requestPasswordReset(request(), 'nobody@example.test', send), undefined);
  assert.equal(await service.requestPasswordReset(request(), 'invalid email', send), undefined);
  assert.equal(await service.requestPasswordReset(request(), loginEmail, send), undefined);
  await service.requestPasswordReset(request(undefined, 'ip2'), loginEmail, send);
  assert.equal(outbox.length, 1);
  const [{ token }] = outbox;
  await assert.rejects(service.verifyEmail(request(), token), expectStatus(400));
  const results = await Promise.allSettled([
    service.resetPassword(request(), token, replacement),
    service.resetPassword(request(undefined, 'ip2'), token, 'different-candidate-password'),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.deepEqual(results.find((result) => result.status === 'rejected')?.reason.status, 400);
  assert.equal((await state(old)).user, null);
  await assert.rejects(login('learner'), expectStatus(401));
  const newPassword = results[0].status === 'fulfilled' ? replacement : 'different-candidate-password';
  assert.equal((await state(await login(loginEmail, newPassword))).emailVerified, true);
});

test('forgot throttles rotating email inputs by address without exposing the limit', async () => {
  const { service, outbox, send, seedVerified } = fixture();
  seedVerified('learner', loginEmail);
  for (let i = 0; i < 15; i++) await service.requestPasswordReset(request(), `unknown-${i}@example.test`, send);
  assert.equal(await service.requestPasswordReset(request(), loginEmail, send), undefined);
  assert.equal(outbox.length, 0);
  await service.requestPasswordReset(request(undefined, 'ip2'), loginEmail, send);
  assert.equal(outbox.length, 1);
});

test('password change returns a live replacement session and invalidates old sessions and mail tokens', async () => {
  const { service, outbox, send, seedVerified, login, state } = fixture();
  seedVerified('learner', loginEmail);
  const old = await login(loginEmail);
  await service.requestPasswordReset(request(), loginEmail, send);
  await service.requestVerification(old, 'alternate@example.test', password, send);
  await assert.rejects(service.changePassword(old, 'not-current-password', replacement), expectStatus(401));
  const changed = await service.changePassword(old, password, replacement);
  const fresh = request(changed.cookie.split(';', 1)[0]);
  assert.ok(await service.readSession(fresh));
  assert.equal((await state(fresh)).email, loginEmail);
  assert.equal(await service.readSession(old), null);
  await assert.rejects(service.resetPassword(request(), outbox[0].token, replacement), expectStatus(400));
  await assert.rejects(service.verifyEmail(request(), outbox[1].token), expectStatus(400));
});

test('links expire and locking blocks recovery even after an account is restored', async () => {
  const { service, outbox, send, seed, seedVerified, login, advance } = fixture();
  seedVerified('learner', loginEmail);
  seed('administrator', { role: 'admin' });
  const user = await login('learner');
  const admin = await login('administrator');
  await service.requestVerification(user, 'alternate@example.test', password, send);
  await service.requestPasswordReset(request(), loginEmail, send);
  advance(20 * 60_000);
  await assert.rejects(service.resetPassword(request(), outbox[1].token, replacement), expectStatus(400));
  advance(10 * 60_000);
  await assert.rejects(service.verifyEmail(request(), outbox[0].token), expectStatus(400));
  await service.requestPasswordReset(request(), loginEmail, send);
  await service.updateAdminAccount(admin, { username: 'learner', role: 'learner', disabled: true });
  await service.requestPasswordReset(request(undefined, 'ip2'), loginEmail, send);
  assert.equal(outbox.length, 3);
  await assert.rejects(service.resetPassword(request(), outbox[2].token, replacement), expectStatus(400));
  await service.updateAdminAccount(admin, { username: 'learner', role: 'learner', disabled: false });
  await assert.rejects(service.resetPassword(request(), outbox[2].token, replacement), expectStatus(400));
});
