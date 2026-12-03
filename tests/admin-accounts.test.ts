import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { createAccountHandler } from '../api/account.ts';
import { createAdminAccountsHandler } from '../api/admin-accounts.ts';
import type { AccountRole, AccountState, AdminAccount } from '../content/account.ts';
import { accountPath, createAccounts, passwordDigest, type AccountStorage, type StoredAccount } from '../server/accounts.ts';

const origin = 'https://vstep.example';
const adminUrl = `${origin}/api/admin-accounts`;
const accountUrl = `${origin}/api/account`;
const password = 'admin-test-password-12';
const salt = randomBytes(16).toString('base64url');
const passwordHash = await passwordDigest(password, salt);
type List = { accounts: AdminAccount[]; cursor?: string };

function setup() {
  const records = new Map<string, { etag: string; body: string }>();
  let sequence = 0;
  let beforeUpdate: ((path: string) => void) | undefined;
  let receivedCursor: string | undefined;

  function write(path: string, body: string) {
    records.set(path, { etag: String(++sequence), body });
  }

  const storage: AccountStorage = {
    async read(path) {
      return records.get(path) ?? null;
    },
    async write(path, body, options) {
      beforeUpdate?.(path);
      if (records.get(path)?.etag !== options?.ifMatch) return false;
      write(path, body);
      return true;
    },
    async remove(path) {
      records.delete(path);
    },
    async list(prefix, cursor, limit) {
      receivedCursor = cursor;
      const all = [...records.keys()].filter((path) => path.startsWith(prefix));
      const start = cursor === 'test/=+raw-cursor' ? 2 : 0;
      assert.equal(limit, 24);
      return { pathnames: all.slice(start, start + 2), cursor: start + 2 < all.length ? 'test/=+raw-cursor' : undefined };
    },
  };

  const service = createAccounts({
    storage, secret: 'example-3cc48f-account-secret-for-tests-only',
    now: () => Date.UTC(2026, 10, 15), address: () => '192.0.2.8',
  });
  const admin = createAdminAccountsHandler(() => service);
  const accounts = createAccountHandler(() => service);

  function seed(username: string, role?: AccountRole, owner?: true) {
    const account: StoredAccount = { id: randomUUID(), username, salt, passwordHash, kdf: 'scrypt-v1', role, owner, email: `${username}@example.test` };
    write(accountPath(username), JSON.stringify(account));
    return account;
  }

  async function start(username: string, action: 'register' | 'login' = 'login', extra?: object) {
    const response = await accounts.fetch(new Request(accountUrl, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, username, password, ...extra }),
    }));
    return response;
  }

  async function login(username: string) {
    const response = await start(username);
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return cookie.split(';', 1)[0];
  }

  function get(cookie?: string, query = '') {
    return admin.fetch(new Request(adminUrl + query, { headers: cookie ? { Cookie: cookie } : undefined }));
  }

  function update(cookie: string, payload: unknown, site = origin) {
    return admin.fetch(new Request(adminUrl, {
      method: 'POST', headers: { Cookie: cookie, Origin: site, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }));
  }

  async function state(cookie: string): Promise<AccountState> {
    const response = await accounts.fetch(new Request(accountUrl, { headers: { Cookie: cookie } }));
    assert.equal(response.status, 200);
    return response.json();
  }

  return {
    records, seed, login, start, get, update, state, service, write, receivedCursor: () => receivedCursor,
    setBeforeUpdate: (hook?: (path: string) => void) => { beforeUpdate = hook; },
  };
}

test('administrator can list redacted accounts with opaque pagination and name search', async () => {
  const fixture = setup();
  const owner = fixture.seed('owner', 'admin', true);
  fixture.seed('teacher', 'editor');
  const learner = fixture.seed('learner');
  const other = fixture.seed('teacher_two', 'editor');
  const cookie = await fixture.login(owner.username);
  const first = await fixture.get(cookie);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const page: List = await first.json();
  assert.deepEqual(page.accounts.find(({ username }) => username === owner.username),
    { id: owner.id, username: 'owner', role: 'admin', owner: true, disabled: false });
  assert.equal(page.cursor, 'test/=+raw-cursor');

  const second: List = await (await fixture.get(cookie, `?q=Tea&cursor=${encodeURIComponent(page.cursor)}`)).json();
  assert.equal(fixture.receivedCursor(), page.cursor);
  assert.deepEqual(second.accounts, [{ id: other.id, username: 'teacher_two', role: 'editor', disabled: false }]);
  assert.equal(second.cursor, undefined);

  const exact: List = await (await fixture.get(cookie, '?q=LEARNER')).json();
  assert.deepEqual(exact, { accounts: [{ id: learner.id, username: 'learner', role: 'learner', disabled: false }] });
  assert.deepEqual((await fixture.state(cookie)).user, { id: owner.id, username: 'owner', role: 'admin', owner: true });
});

test('guest, learner and editor cannot access management, and registration ignores privilege fields', async () => {
  const fixture = setup();
  fixture.seed('editor', 'editor');
  const signup = await fixture.start('learner', 'register', { role: 'admin', owner: true, email: 'someone@example.test' });
  assert.equal(signup.status, 200);
  const registered: AccountState = await signup.json();
  assert.deepEqual(registered.user && Object.keys(registered.user).sort(), ['id', 'username']);
  const learnerCookie = signup.headers.get('set-cookie')!.split(';', 1)[0];
  const editorCookie = await fixture.login('editor');
  assert.equal((await fixture.get()).status, 401);
  assert.equal((await fixture.get(learnerCookie)).status, 403);
  assert.equal((await fixture.get(editorCookie)).status, 403);
  assert.equal((await fixture.update(editorCookie, { username: 'learner', role: 'editor', disabled: false })).status, 403);
});

test('existing cookies pick up promotion and demotion and only owner can change admins', async () => {
  const fixture = setup();
  fixture.seed('owner', 'admin', true);
  fixture.seed('delegate', 'admin');
  fixture.seed('learner');
  const ownerCookie = await fixture.login('owner');
  const delegateCookie = await fixture.login('delegate');
  const learnerCookie = await fixture.login('learner');

  assert.equal((await fixture.update(ownerCookie, { username: 'owner', role: 'admin', disabled: true })).status, 403);
  assert.equal((await fixture.update(ownerCookie, { username: 'owner', role: 'editor', disabled: false })).status, 403);
  assert.equal((await fixture.update(delegateCookie, { username: 'OWNER', role: 'admin', disabled: true })).status, 403);
  assert.equal((await fixture.update(delegateCookie, { username: 'delegate', role: 'learner', disabled: false })).status, 403);
  assert.equal((await fixture.update(delegateCookie, { username: 'learner', role: 'admin', disabled: false })).status, 403);

  const editor = await fixture.update(delegateCookie, { username: 'LEARNER', role: 'editor', disabled: false });
  assert.equal(editor.status, 200);
  assert.equal((await fixture.state(learnerCookie)).user?.role, 'editor');
  assert.equal((await fixture.get(learnerCookie)).status, 403);

  assert.equal((await fixture.update(ownerCookie, { username: 'learner', role: 'admin', disabled: false })).status, 200);
  assert.equal((await fixture.get(learnerCookie)).status, 200);
  assert.equal((await fixture.update(ownerCookie, { username: 'learner', role: 'learner', disabled: false })).status, 200);
  assert.equal((await fixture.get(learnerCookie)).status, 403);
});

test('locking permanently revokes earlier cookies, preserves practice data and allows fresh login after restore', async () => {
  const fixture = setup();
  fixture.seed('administrator', 'admin');
  fixture.seed('user');
  const adminCookie = await fixture.login('administrator');
  const before = await fixture.login('user');
  const user = (await fixture.state(before)).user!;
  const pair = { examId: 4, skill: 'reading' as const, grade: { kind: 'objective' as const, score: 8, correct: 32, total: 40, items: [], transcripts: {} } };
  await fixture.service.saveAttempt(user, pair);

  const legacySession = before.split('=')[1].split('.')[0];
  const legacyPath = `vstep/v1/sessions/${legacySession}.json`;
  const record = JSON.parse(fixture.records.get(legacyPath)!.body);
  delete record.sessionEpoch;
  fixture.write(legacyPath, JSON.stringify(record));
  assert.equal((await fixture.state(before)).history.length, 1);

  const locked = await fixture.update(adminCookie, { username: 'user', role: 'learner', disabled: true });
  assert.equal(locked.status, 200);
  assert.equal((await fixture.state(before)).user, null);
  assert.equal((await fixture.start('user')).status, 403);
  assert.equal((await fixture.update(adminCookie, { username: 'user', role: 'learner', disabled: false })).status, 200);
  assert.equal((await fixture.state(before)).user, null);
  const fresh = await fixture.login('user');
  assert.equal((await fixture.state(fresh)).history[0].score, 8);
});

test('rejects cross-site and owner-field writes and reauthorizes after concurrent account promotion', async () => {
  const fixture = setup();
  fixture.seed('administrator', 'admin');
  const learner = fixture.seed('learner');
  const actor = await fixture.login('administrator');
  const change = { username: 'learner', role: 'editor', disabled: false };
  assert.equal((await fixture.update(actor, change, 'https://other.example')).status, 403);
  assert.equal((await fixture.update(actor, { ...change, owner: true })).status, 400);
  assert.equal((await fixture.update(actor, { ...change, username: 'learner\n' })).status, 400);
  const path = accountPath(learner.username);
  fixture.setBeforeUpdate((target) => {
    if (target !== path) return;
    fixture.setBeforeUpdate();
    fixture.write(path, JSON.stringify({ ...learner, role: 'admin' }));
  });
  assert.equal((await fixture.update(actor, change)).status, 403);
  assert.equal(JSON.parse(fixture.records.get(path)!.body).role, 'admin');
  assert.equal(JSON.parse(fixture.records.get(path)!.body).email, learner.email);
});
