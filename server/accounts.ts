import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { BlobError, BlobPreconditionFailedError, del, get, list, put } from '@vercel/blob';
import { completedFullExams, recentAccountAttempts, type AccountAttempt, type AccountMailKind, type AccountProgress, type AccountRole, type AccountState, type AccountUser, type AdminAccount, type SendAccountMail } from '../content/account.ts';
import type { VstepTarget } from '../content/types.ts';

const prefix = 'vstep/v1';
const usernameFormat = /^[a-z0-9_.-]{3,32}(?![\s\S])/;
const usernameInputFormat = /^[A-Za-z0-9_.-]{3,32}(?![\s\S])/;
const accountPrefix = `${prefix}/accounts/`;
const adminPageSize = 24;
const uuidFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sessionDays = 7;
const sessionSeconds = sessionDays * 86_400;
const authWindowMs = 5 * 60_000;
const limitPerAddress = 60;
const limitPerName = 8;
const writeRetries = 6;
const mailCooldown = 60_000;
const mailTokenFormat = /^[A-Za-z0-9_-]{43}(?![\s\S])/;
const mailExpiry = { 'verify-email': 30 * 60_000, 'reset-password': 20 * 60_000 };

type MailChallenge = { hash: string; sentAt: number };
export type StoredAccount = AccountUser & {
  salt: string; passwordHash: string; kdf: 'scrypt-v1'; email?: string; emailVerified?: boolean;
  pendingEmail?: string; verification?: MailChallenge; reset?: MailChallenge; disabled?: boolean; sessionEpoch?: number;
};
type MailToken = { user: AccountUser; email: string; kind: AccountMailKind; expires: number; epoch: number };
type EmailClaim = { id: string; username: string; claim: string };
type StoredSession = { expires: number; user: AccountUser; sessionEpoch?: number };
type SyncHistory = Omit<AccountState, 'user' | 'email' | 'emailVerified'>;
type RateWindow = { until: number; count: number; names: [string, number][] };
type AttemptInput = Pick<AccountAttempt, 'examId' | 'skill' | 'grade' | 'mode' | 'fullExamId'>;

export type AccountStorage = {
  read(path: string): Promise<{ body: string; etag: string } | null>;
  write(path: string, body: string, options?: { ifMatch?: string; ttlDays?: number }): Promise<boolean>;
  remove(path: string): Promise<void>;
  list?(prefix: string, cursor?: string, limit?: number): Promise<{ pathnames: string[]; cursor?: string }>;
};

export class AccountError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) {
    super(message);
  }
}

export function sameSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function mac(secret: string, scope: string, value: string) {
  return createHmac('sha256', secret).update(scope).update('\0').update(value).digest('base64url');
}

export function passwordDigest(password: string, salt: string) {
  return new Promise<string>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, 'base64url'), 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, derived) => {
      if (error) reject(error);
      else resolve(derived.toString('base64url'));
    });
  });
}

const dummySalt = randomBytes(16).toString('base64url');
const dummyHash = randomBytes(64).toString('base64url');
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const accountPath = (name: string) => `${accountPrefix}${sha256(name)}.json`;
export const emailIndexPath = (email: string) => `${prefix}/emails/${sha256(email)}.json`;
const mailPath = (hash: string) => `${prefix}/mail/${hash}.json`;
const sessionPath = (id: string) => `${prefix}/sessions/${id}.json`;
const historyPath = (id: string) => `${prefix}/history/${id}.json`;
const emptyHistory = (): SyncHistory => ({ history: [], progress: [] });
const currentEpoch = (account: StoredAccount) => account.sessionEpoch ?? 0;
const verificationEmail = (account: StoredAccount) => account.pendingEmail ?? account.email;

export function normalizeAccountEmail(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 320) return;
  const email = input.trim().toLowerCase();
  if (email.length > 254) return;
  const [local, domain, ...rest] = email.split('@');
  if (!local || !domain || rest.length || local.length > 64 || !/^[a-z0-9.!#$%&'*+/=?^_|{}~-]+$/.test(local) ||
    local.startsWith('.') || local.endsWith('.') || local.includes('..')) return;
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return;
  return email;
}

function validPassword(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 256) return false;
  const length = [...value].length;
  return length >= 10 && length <= 128;
}

function selfEmail(account: StoredAccount) {
  const verified = account.emailVerified === true;
  const email = verified ? account.email : verificationEmail(account);
  return email ? { email, emailVerified: verified } : {};
}

function invalidLink() {
  return new AccountError(400, 'Liên kết đã hết hạn hoặc không còn hiệu lực. Vui lòng yêu cầu liên kết mới.');
}

async function newCredentials(password: string) {
  const salt = randomBytes(16).toString('base64url');
  return { salt, passwordHash: await passwordDigest(password, salt) };
}

async function matchesPassword(account: StoredAccount | undefined, password: string) {
  const hash = await passwordDigest(password, account?.salt ?? dummySalt);
  return sameSecret(hash, account?.passwordHash ?? dummyHash) && account?.kdf === 'scrypt-v1';
}

function userFrom(value: AccountUser): AccountUser {
  if (typeof value?.id !== 'string' || !uuidFormat.test(value.id) || typeof value.username !== 'string' || !usernameFormat.test(value.username)) {
    throw new AccountError(503, 'Không thể đọc dữ liệu tài khoản.');
  }
  const role = value.role === 'admin' || value.role === 'editor' ? value.role : undefined;
  return { id: value.id, username: value.username, ...(role && { role }), ...(role === 'admin' && value.owner === true && { owner: true }) };
}

function adminAccount(value: StoredAccount): AdminAccount {
  const user = userFrom(value);
  return { ...user, role: user.role ?? 'learner', disabled: value.disabled === true };
}

export function isAccountOriginAllowed(request: Request) {
  return request.headers.get('origin') === new URL(request.url).origin && request.headers.get('sec-fetch-site') !== 'cross-site';
}

function cookieName(request: Request) {
  return new URL(request.url).protocol === 'https:' ? '__Host-vstep_session' : 'vstep_session';
}

function sessionCookie(request: Request, token = '', maxAge = 0) {
  const name = cookieName(request);
  const secure = name.startsWith('__Host-') ? '; Secure' : '';
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearAccountSessionCookie(request: Request) {
  return sessionCookie(request);
}

function blobStorage(token?: string): AccountStorage {
  const read: AccountStorage['read'] = async (path) => {
    // Read the strong ETag needed for a conditional overwrite, even for large JSON blobs.
    const result = await get(path, { access: 'private', token, useCache: false, headers: { 'accept-encoding': 'identity' } });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream) throw new Error('Private data is unavailable');
    return { body: await new Response(result.stream).text(), etag: result.blob.etag };
  };
  return {
    read,
    async list(prefix, cursor, limit) {
      const page = await list({ prefix, cursor, limit, token });
      return { pathnames: page.blobs.map(({ pathname }) => pathname), ...(page.hasMore && { cursor: page.cursor }) };
    },
    async write(path, body, { ifMatch, ttlDays } = {}) {
      try {
        await put(path, body, {
          access: 'private', token, contentType: 'application/json', addRandomSuffix: false,
          allowOverwrite: ifMatch !== undefined, ifMatch, ttlDays,
        });
        return true;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) return false;
        if (error instanceof BlobError && !ifMatch) {
          const existing = await read(path);
          if (existing) return existing.body === body;
        }
        throw error;
      }
    },
    async remove(path) {
      await del(path, { token });
    },
  };
}

function clientAddress(request: Request) {
  const first = request.headers.get('x-vercel-forwarded-for')?.split(',', 1)[0].trim();
  return first && isIP(first) ? first : 'unknown';
}

function newestFirst(a: AccountProgress, b: AccountProgress) {
  return b.date.localeCompare(a.date);
}

export function createAccounts({
  storage, secret, now = Date.now, address = clientAddress,
}: {
  storage: AccountStorage; secret: string; now?: () => number; address?: (request: Request) => string;
}) {
  if (Buffer.byteLength(secret) < 32) throw new Error('The account session secret must contain at least 32 bytes');

  async function read<T>(path: string) {
    const record = await storage.read(path);
    return record ? { data: JSON.parse(record.body) as T, etag: record.etag } : undefined;
  }

  async function takeAuthSlot(
    request: Request, username: string,
    { scope = 'address', addressLimit = limitPerAddress, nameLimit = limitPerName } = {},
  ) {
    const path = `${prefix}/limits/${mac(secret, scope, address(request))}.json`;
    for (let attempt = 0; attempt < writeRetries; attempt++) {
      const existing = await read<RateWindow>(path);
      const time = now();
      const current = existing && time < existing.data.until ? existing.data : { until: time + authWindowMs, count: 0, names: [] };
      const nameCount = current.names.find(([name]) => name === username)?.[1] ?? 0;
      if (current.count >= addressLimit || nameCount >= nameLimit) {
        throw new AccountError(429, 'Bạn đã thử quá nhiều lần. Vui lòng chờ rồi thử lại.', Math.ceil((current.until - time) / 1000));
      }
      const names: RateWindow['names'] = [...current.names.filter(([name]) => name !== username), [username, nameCount + 1]];
      if (await storage.write(path, JSON.stringify({ until: current.until, count: current.count + 1, names }), { ifMatch: existing?.etag, ttlDays: 1 })) return;
      if (attempt + 1 < writeRetries) await delay(12 * (attempt + 1) + Math.random() * 20);
    }
    throw new AccountError(503, 'Đăng nhập đang bận. Vui lòng thử lại.', 2);
  }

  function signedSession(request: Request) {
    const name = `${cookieName(request)}=`;
    const token = request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(name))?.slice(name.length);
    if (!token || token.length > 150) return;
    const [id, timestamp, signature, ...extra] = token.split('.');
    if (!uuidFormat.test(id) || !/^\d{9,12}$/.test(timestamp ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(signature ?? '') || extra.length) return;
    const expires = Number(timestamp);
    if (expires <= Math.floor(now() / 1000) || !sameSecret(signature, mac(secret, 'session', `${id}.${timestamp}`))) return;
    return { id, expires };
  }

  async function createSession(request: Request, user: AccountUser, sessionEpoch = 0) {
    const id = randomUUID();
    const expires = Math.floor(now() / 1000) + sessionSeconds;
    const path = sessionPath(id);
    if (!(await storage.write(path, JSON.stringify({ user: { id: user.id, username: user.username }, expires, sessionEpoch }), { ttlDays: sessionDays }))) {
      throw new AccountError(503, 'Không thể mở phiên đăng nhập. Vui lòng thử lại.');
    }
    const token = `${id}.${expires}`;
    return sessionCookie(request, `${token}.${mac(secret, 'session', token)}`, sessionSeconds);
  }

  async function activeSessionAccount(request: Request) {
    const session = signedSession(request);
    if (!session) return null;
    const stored = (await read<StoredSession>(sessionPath(session.id)))?.data;
    if (!stored || stored.expires !== session.expires) return null;
    const user = userFrom(stored.user);
    const account = await read<StoredAccount>(accountPath(user.username));
    if (!account || account.data.id !== user.id || account.data.disabled === true || currentEpoch(account.data) !== (stored.sessionEpoch ?? 0)) return null;
    return account;
  }

  async function readSession(request: Request): Promise<AccountUser | null> {
    const account = await activeSessionAccount(request);
    return account ? userFrom(account.data) : null;
  }

  async function accountForEmail(email: string) {
    const claim = (await read<EmailClaim>(emailIndexPath(email)))?.data;
    if (!claim || !usernameFormat.test(claim.username)) return;
    const account = (await read<StoredAccount>(accountPath(claim.username)))?.data;
    return account?.id === claim.id && account.emailVerified === true && account.email === email ? account : undefined;
  }

  async function claimEmail(email: string, owner: StoredAccount, hash: string) {
    const path = emailIndexPath(email);
    for (let n = 0; n < writeRetries; n++) {
      const existing = await read<EmailClaim>(path);
      const applicant = (await read<StoredAccount>(accountPath(owner.username)))?.data;
      if (!applicant || applicant.disabled || applicant.id !== owner.id || currentEpoch(applicant) !== currentEpoch(owner) ||
        applicant.verification?.hash !== hash || verificationEmail(applicant) !== email) throw invalidLink();
      if (existing?.data.id === owner.id && existing.data.claim === hash) return;
      if (existing && existing.data.id !== owner.id) {
        const holderPath = accountPath(existing.data.username);
        const holder = await read<StoredAccount>(holderPath);
        if (holder?.data.id === existing.data.id) {
          const { data, etag } = holder;
          if (data.emailVerified === true && data.email === email) throw new AccountError(409, 'Email này đã được liên kết với tài khoản khác.');
          if (!data.disabled && verificationEmail(data) === email && data.verification?.hash === existing.data.claim) {
            if (now() - data.verification.sentAt < mailExpiry['verify-email']) throw new AccountError(409, 'Email này đã được liên kết với tài khoản khác.');
            // Retire the expired challenge before replacing its claim so a late finalizer cannot commit.
            if (!await storage.write(holderPath, JSON.stringify({ ...data, verification: undefined }), { ifMatch: etag })) continue;
          }
        }
      }
      const claim: EmailClaim = { id: owner.id, username: owner.username, claim: hash };
      if (await storage.write(path, JSON.stringify(claim), { ifMatch: existing?.etag })) return;
      if (n + 1 < writeRetries) await delay(12 * (n + 1));
    }
    throw new AccountError(503, 'Chưa thể liên kết email. Vui lòng thử lại.');
  }

  async function createMailToken(kind: AccountMailKind, email: string, account: StoredAccount) {
    const token = randomBytes(32).toString('base64url');
    const hash = sha256(token);
    const sentAt = now();
    const record: MailToken = {
      user: { id: account.id, username: account.username }, email, kind, expires: sentAt + mailExpiry[kind], epoch: currentEpoch(account),
    };
    if (!await storage.write(mailPath(hash), JSON.stringify(record), { ttlDays: 1 })) throw new AccountError(503, 'Chưa thể gửi liên kết. Vui lòng thử lại.');
    return { token, challenge: { hash, sentAt } };
  }

  async function readMailToken(kind: AccountMailKind, input: unknown) {
    if (typeof input !== 'string' || !mailTokenFormat.test(input)) throw invalidLink();
    const hash = sha256(input);
    const record = (await read<MailToken>(mailPath(hash)))?.data;
    if (!record || record.kind !== kind || record.expires <= now()) throw invalidLink();
    return { record, hash };
  }

  async function updateWithMailToken(
    kind: AccountMailKind, input: unknown,
    update: (account: StoredAccount, email: string, hash: string) => Promise<StoredAccount>,
  ) {
    const { record, hash } = await readMailToken(kind, input);
    const path = accountPath(record.user.username);
    for (let n = 0; n < writeRetries; n++) {
      const current = await read<StoredAccount>(path);
      const account = current?.data;
      if (!current || !account || account.id !== record.user.id || account.disabled || currentEpoch(account) !== record.epoch || record.expires <= now()) throw invalidLink();
      if (kind === 'verify-email' ? account.verification?.hash !== hash || verificationEmail(account) !== record.email :
        account.reset?.hash !== hash || account.email !== record.email || account.emailVerified !== true) throw invalidLink();
      const updated = await update(account, record.email, hash);
      if (record.expires <= now()) throw invalidLink();
      // The same write consumes the token and persists the account change.
      if (await storage.write(path, JSON.stringify(updated), { ifMatch: current.etag })) return updated;
      if (n + 1 < writeRetries) await delay(12 * (n + 1));
    }
    throw new AccountError(503, 'Chưa lưu được thay đổi tài khoản. Vui lòng thử lại.');
  }

  async function requireAdmin(request: Request) {
    const actor = await readSession(request);
    if (!actor) throw new AccountError(401, 'Hãy đăng nhập để tiếp tục.');
    if (actor.role !== 'admin') throw new AccountError(403, 'Bạn cần quyền quản trị tài khoản.');
    return actor;
  }

  async function accountPage(query: string, cursor?: string) {
    if (query && !cursor && usernameFormat.test(query)) {
      const exact = (await read<StoredAccount>(accountPath(query)))?.data;
      if (exact) return { accounts: [adminAccount(exact)] };
    }
    if (!storage.list) throw new AccountError(503, 'Chưa thể tải danh sách tài khoản.');
    const page = await storage.list(accountPrefix, cursor, adminPageSize);
    const rows = await Promise.all(page.pathnames.map((path) => read<StoredAccount>(path)));
    const accounts = rows.flatMap((record) => record && record.data.username.startsWith(query) ? [adminAccount(record.data)] : []);
    accounts.sort((a, b) => a.username.localeCompare(b.username));
    return { accounts, cursor: page.cursor };
  }

  return {
    async listAdminAccounts(request: Request, query: string, cursor?: string) {
      await requireAdmin(request);
      return accountPage(query, cursor);
    },

    async updateAdminAccount(request: Request, change: { username: string; role: AccountRole; disabled: boolean }) {
      const path = accountPath(change.username);
      for (let n = 0; n < writeRetries; n++) {
        const actor = await requireAdmin(request);
        const current = await read<StoredAccount>(path);
        if (!current) throw new AccountError(404, 'Không tìm thấy tài khoản.');
        const previous = adminAccount(current.data);
        if (current.data.owner === true || (!actor.owner && (previous.role === 'admin' || change.role === 'admin'))) {
          throw new AccountError(403, 'Bạn không có quyền thay đổi tài khoản này.');
        }
        if (previous.role === change.role && previous.disabled === change.disabled) return previous;
        const updated: StoredAccount = { ...current.data, role: change.role, disabled: change.disabled };
        if (change.disabled && !previous.disabled) {
          updated.sessionEpoch = currentEpoch(current.data) + 1;
          delete updated.verification;
          delete updated.reset;
        }
        if (await storage.write(path, JSON.stringify(updated), { ifMatch: current.etag })) return adminAccount(updated);
        if (n + 1 < writeRetries) await delay(12 * (n + 1) + Math.random() * 20);
      }
      throw new AccountError(503, 'Chưa lưu được thay đổi tài khoản. Vui lòng thử lại.', 2);
    },

    async authenticate(request: Request, action: 'register' | 'login', identifier: unknown, password: unknown, optionalEmail?: unknown) {
      const username = typeof identifier === 'string' && usernameInputFormat.test(identifier) ? identifier.toLowerCase() : undefined;
      const loginEmail = !username && action === 'login' ? normalizeAccountEmail(identifier) : undefined;
      if ((!username && !loginEmail) || !validPassword(password)) {
        throw new AccountError(400, action === 'login' ? 'Nhập tên đăng nhập hoặc email và mật khẩu có 10–128 ký tự.' :
          'Tên đăng nhập gồm 3–32 chữ cái không dấu, chữ số, dấu chấm, gạch dưới hoặc gạch ngang. Mật khẩu cần 10–128 ký tự.');
      }
      if (loginEmail) await takeAuthSlot(request, sha256(loginEmail), { scope: 'email-lookup' });
      const account = loginEmail ? await accountForEmail(loginEmail) : undefined;
      await takeAuthSlot(request, username ?? account?.username ?? sha256(loginEmail!));
      if (action === 'register' && username) {
        const email = normalizeAccountEmail(optionalEmail);
        if (optionalEmail !== undefined && optionalEmail !== '' && !email) throw new AccountError(400, 'Email không hợp lệ.');
        const data: StoredAccount = { id: randomUUID(), username, ...(await newCredentials(password)), kdf: 'scrypt-v1', ...(email && { email }) };
        if (!(await storage.write(accountPath(username), JSON.stringify(data)))) throw new AccountError(409, 'Tên đăng nhập này đã được sử dụng.');
        const user = userFrom(data);
        return { user, cookie: await createSession(request, user) };
      }
      const candidate = loginEmail ? account : (await read<StoredAccount>(accountPath(username!)))?.data;
      if (!await matchesPassword(candidate, password) || !candidate) throw new AccountError(401, 'Tên đăng nhập hoặc mật khẩu chưa đúng.');
      const latest = loginEmail ? (await read<StoredAccount>(accountPath(candidate.username)))?.data : candidate;
      if (!latest || latest.id !== candidate.id || currentEpoch(latest) !== currentEpoch(candidate) ||
        (loginEmail && (latest.email !== loginEmail || latest.emailVerified !== true))) throw new AccountError(401, 'Tên đăng nhập hoặc mật khẩu chưa đúng.');
      if (latest.disabled === true) throw new AccountError(403, 'Tài khoản đang bị khóa.');
      const user = userFrom(latest);
      return { user, cookie: await createSession(request, user, currentEpoch(latest)) };
    },

    async changePassword(request: Request, currentPassword: unknown, newPassword: unknown) {
      if (!validPassword(currentPassword) || !validPassword(newPassword) || currentPassword === newPassword) {
        throw new AccountError(400, 'Mật khẩu mới cần 10–128 ký tự và phải khác mật khẩu hiện tại.');
      }
      const signedIn = await activeSessionAccount(request);
      if (!signedIn) throw new AccountError(401, 'Hãy đăng nhập để đổi mật khẩu.');
      const { data: account } = signedIn;
      await takeAuthSlot(request, account.username, { scope: 'change-password', addressLimit: 30, nameLimit: 6 });
      if (!await matchesPassword(account, currentPassword)) throw new AccountError(401, 'Mật khẩu hiện tại chưa đúng.');
      const credentials = await newCredentials(newPassword);
      const path = accountPath(account.username);
      let current = signedIn;
      for (let n = 0; n < writeRetries; n++) {
        const updated: StoredAccount = { ...current.data, ...credentials, sessionEpoch: currentEpoch(current.data) + 1, verification: undefined, reset: undefined };
        if (await storage.write(path, JSON.stringify(updated), { ifMatch: current.etag })) {
          const user = userFrom(updated);
          return { user, cookie: await createSession(request, user, currentEpoch(updated)) };
        }
        const latest = await activeSessionAccount(request);
        if (!latest || latest.data.passwordHash !== account.passwordHash || currentEpoch(latest.data) !== currentEpoch(account)) {
          throw new AccountError(401, 'Phiên đã thay đổi. Vui lòng đăng nhập lại.');
        }
        current = latest;
      }
      throw new AccountError(503, 'Chưa thể đổi mật khẩu. Vui lòng thử lại.');
    },

    async requestVerification(request: Request, input: unknown, currentPassword: unknown, send: SendAccountMail) {
      const email = normalizeAccountEmail(input);
      if (!email || !validPassword(currentPassword)) throw new AccountError(400, 'Nhập email hợp lệ và mật khẩu hiện tại.');
      const signedIn = await activeSessionAccount(request);
      if (!signedIn) throw new AccountError(401, 'Hãy đăng nhập để liên kết email.');
      const account = signedIn.data;
      await takeAuthSlot(request, account.username, { scope: 'send-verification', addressLimit: 15, nameLimit: 5 });
      if (!await matchesPassword(account, currentPassword)) throw new AccountError(401, 'Mật khẩu hiện tại chưa đúng.');
      if (account.email === email && account.emailVerified === true) return;
      const claimed = await accountForEmail(email);
      if (claimed && claimed.id !== account.id) throw new AccountError(409, 'Email này đã được liên kết với tài khoản khác.');
      const path = accountPath(account.username);
      let current = signedIn;
      let link: Awaited<ReturnType<typeof createMailToken>> | undefined;
      for (let n = 0; n < writeRetries; n++) {
        if (current.data.email === email && current.data.emailVerified === true) return;
        const retryAfter = current.data.verification ? mailCooldown - (now() - current.data.verification.sentAt) : 0;
        if (retryAfter > 0) throw new AccountError(429, 'Vui lòng chờ trước khi gửi lại email.', Math.ceil(retryAfter / 1000));
        link ??= await createMailToken('verify-email', email, current.data);
        const updated = { ...current.data, pendingEmail: email, verification: link.challenge };
        if (await storage.write(path, JSON.stringify(updated), { ifMatch: current.etag })) {
          await send('verify-email', email, link.token);
          return;
        }
        const latest = await activeSessionAccount(request);
        if (!latest || currentEpoch(latest.data) !== currentEpoch(account)) throw new AccountError(401, 'Phiên đã thay đổi. Vui lòng đăng nhập lại.');
        current = latest;
      }
      throw new AccountError(503, 'Chưa thể gửi liên kết. Vui lòng thử lại.');
    },

    async verifyEmail(request: Request, token: unknown): Promise<AccountUser> {
      await takeAuthSlot(request, 'links', { scope: 'verify-email', addressLimit: 30, nameLimit: 30 });
      const account = await updateWithMailToken('verify-email', token, async (current, email, hash) => {
        await claimEmail(email, current, hash);
        return { ...current, email, emailVerified: true, pendingEmail: undefined, verification: undefined, reset: undefined };
      });
      return userFrom(account);
    },

    async requestPasswordReset(request: Request, input: unknown, send: SendAccountMail) {
      const email = normalizeAccountEmail(input);
      if (!email) return;
      try {
        await takeAuthSlot(request, sha256(email), { scope: 'forgot-password', addressLimit: 15, nameLimit: 3 });
      } catch (error) {
        if (error instanceof AccountError && error.status === 429) return;
        throw error;
      }
      const account = await accountForEmail(email);
      if (!account || account.disabled) return;
      const path = accountPath(account.username);
      let link: Awaited<ReturnType<typeof createMailToken>> | undefined;
      for (let n = 0; n < writeRetries; n++) {
        const current = await read<StoredAccount>(path);
        if (!current || current.data.id !== account.id || current.data.disabled || currentEpoch(current.data) !== currentEpoch(account) ||
          current.data.emailVerified !== true || current.data.email !== email || (current.data.reset && now() - current.data.reset.sentAt < mailCooldown)) return;
        link ??= await createMailToken('reset-password', email, current.data);
        if (await storage.write(path, JSON.stringify({ ...current.data, reset: link.challenge }), { ifMatch: current.etag })) {
          await send('reset-password', email, link.token);
          return;
        }
        if (n + 1 < writeRetries) await delay(12 * (n + 1));
      }
    },

    async resetPassword(request: Request, token: unknown, newPassword: unknown) {
      if (!validPassword(newPassword)) throw new AccountError(400, 'Mật khẩu mới cần 10–128 ký tự.');
      await takeAuthSlot(request, 'links', { scope: 'reset-password', addressLimit: 20, nameLimit: 20 });
      let credentials: Awaited<ReturnType<typeof newCredentials>> | undefined;
      await updateWithMailToken('reset-password', token, async (account) => {
        credentials ??= await newCredentials(newPassword);
        return { ...account, ...credentials, sessionEpoch: currentEpoch(account) + 1, verification: undefined, reset: undefined };
      });
    },

    readSession,

    async logout(request: Request) {
      const session = signedSession(request);
      if (session) await storage.remove(sessionPath(session.id));
      return sessionCookie(request);
    },

    async state(user: AccountUser | null): Promise<AccountState> {
      if (!user) return { user, ...emptyHistory() };
      const [history, account] = await Promise.all([
        read<SyncHistory>(historyPath(userFrom(user).id)), read<StoredAccount>(accountPath(user.username)),
      ]);
      if (!account || account.data.id !== user.id || account.data.disabled) return { user: null, ...emptyHistory() };
      return { user: userFrom(account.data), ...(history?.data ?? emptyHistory()), ...selfEmail(account.data) };
    },

    async saveTarget(user: AccountUser, target: VstepTarget | null | undefined, targetDate?: string | null, dailyStudyMinutes?: number): Promise<AccountState> {
      const path = historyPath(userFrom(user).id);
      for (let n = 0; n < writeRetries; n++) {
        const existing = await read<SyncHistory>(path);
        const current = existing?.data ?? emptyHistory();
        const update: SyncHistory = {
          ...current,
          ...(target !== undefined && { target: target ?? undefined, targetDate: target && targetDate !== null ? targetDate ?? current.targetDate : undefined }),
          dailyStudyMinutes: dailyStudyMinutes ?? current.dailyStudyMinutes,
        };
        const unchanged = current.target === update.target && current.targetDate === update.targetDate && current.dailyStudyMinutes === update.dailyStudyMinutes;
        if (unchanged || await storage.write(path, JSON.stringify(update), { ifMatch: existing?.etag })) {
          const account = (await read<StoredAccount>(accountPath(user.username)))?.data;
          return { user, ...update, ...(account?.id === user.id && selfEmail(account)) };
        }
        if (n + 1 < writeRetries) await delay(12 * (n + 1) + Math.random() * 20);
      }
      throw new AccountError(503, 'Chưa lưu được mục tiêu. Vui lòng thử lại.', 2);
    },

    async saveAttempt(user: AccountUser, { examId, skill, grade, mode, fullExamId }: AttemptInput): Promise<AccountAttempt> {
      const path = historyPath(userFrom(user).id);
      const progress: AccountProgress = { examId, skill, score: grade.score, date: new Date(now()).toISOString() };
      const attempt: AccountAttempt = { id: randomUUID(), ...progress, grade, ...(mode && { mode }), ...(fullExamId && { fullExamId }) };
      const forExercise = (item: AccountProgress) => item.examId === examId && item.skill === skill;
      for (let n = 0; n < writeRetries; n++) {
        const existing = await read<SyncHistory>(path);
        const current = existing?.data ?? emptyHistory();
        const submitted = fullExamId && current.history.find((item) => item.fullExamId === fullExamId && forExercise(item));
        if (submitted) return submitted;
        const newer = current.progress.find((item) => forExercise(item) && item.date > progress.date);
        const attempts = [attempt, ...current.history].sort(newestFirst);
        const fullExams = completedFullExams(attempts, current.fullExams);
        const update: SyncHistory = {
          ...current,
          history: recentAccountAttempts(attempts),
          progress: [newer ?? progress, ...current.progress.filter((item) => !forExercise(item))].sort(newestFirst),
          ...(fullExams.length && { fullExams }),
        };
        if (await storage.write(path, JSON.stringify(update), { ifMatch: existing?.etag })) return attempt;
        if (n + 1 < writeRetries) await delay(12 * (n + 1) + Math.random() * 20);
      }
      throw new AccountError(503, 'Chưa lưu được bài vào tài khoản. Vui lòng thử lại.', 2);
    },
  };
}

export type AccountService = ReturnType<typeof createAccounts>;

export function configuredBlobStorage(): AccountStorage | undefined {
  const token = process.env.VSTEP_BLOB_READ_WRITE_TOKEN ?? process.env.BLOB_READ_WRITE_TOKEN;
  if (token || (process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN)) return blobStorage(token);
}

export function configuredAccounts(): AccountService | undefined {
  const secret = process.env.VSTEP_SESSION_SECRET;
  const storage = configuredBlobStorage();
  if (storage && secret && Buffer.byteLength(secret) >= 32) return createAccounts({ storage, secret });
}

export async function readSession(request: Request): Promise<AccountUser | null> {
  return (await configuredAccounts()?.readSession(request)) ?? null;
}

export function saveAccountAttempt(user: AccountUser, details: AttemptInput): Promise<AccountAttempt> {
  const service = configuredAccounts();
  if (!service) throw new AccountError(503, 'Chức năng tài khoản đang tạm gián đoạn.');
  return service.saveAttempt(user, details);
}
