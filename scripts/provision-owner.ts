import { randomBytes, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { accountPath, configuredBlobStorage, normalizeAccountEmail, passwordDigest, sameSecret, type StoredAccount } from '../server/accounts.ts';

const input = createInterface({ input: process.stdin, terminal: false });
try {
  const iterator = input[Symbol.asyncIterator]();
  const { value } = await iterator.next();
  input.close();
  const { username, email: emailInput, password } = JSON.parse(value ?? '{}');
  const email = normalizeAccountEmail(emailInput);
  if (typeof username !== 'string' || !/^[a-z0-9_.-]{3,32}$/.test(username)
    || !email
    || typeof password !== 'string' || [...password].length < 10 || [...password].length > 128) {
    throw new Error('Cần tên đăng nhập, email và mật khẩu hợp lệ.');
  }
  const storage = configuredBlobStorage();
  if (!storage) throw new Error('Kho Vercel Blob chưa được cấu hình.');
  const path = accountPath(username);
  const existing = await storage.read(path);
  let account: StoredAccount;
  if (existing) {
    account = JSON.parse(existing.body) as StoredAccount;
    if (account.username !== username || account.kdf !== 'scrypt-v1' || !sameSecret(account.passwordHash, await passwordDigest(password, account.salt))) {
      throw new Error('Tên đăng nhập đã có người sử dụng và thông tin xác thực không khớp.');
    }
  } else {
    const salt = randomBytes(16).toString('base64url');
    account = { id: randomUUID(), username, salt, passwordHash: await passwordDigest(password, salt), kdf: 'scrypt-v1' };
  }
  const next: StoredAccount = { ...account, email, role: 'admin', owner: true, disabled: false };
  if (existing && (account.role !== 'admin' || !account.owner || account.disabled || account.email !== email)) {
    next.sessionEpoch = (account.sessionEpoch ?? 0) + 1;
    delete next.verification;
    delete next.reset;
  }
  if (account.email !== email) {
    delete next.emailVerified;
    delete next.pendingEmail;
  }
  if (!(await storage.write(path, JSON.stringify(next), { ifMatch: existing?.etag }))) {
    throw new Error('Tài khoản vừa được cập nhật. Hãy chạy lại thao tác.');
  }
  process.stdout.write('Đã xác nhận tài khoản chủ sở hữu.\n');
} catch (error) {
  // Parser and storage errors can contain the input or connection details.
  const safe = ['Cần tên đăng nhập, email và mật khẩu hợp lệ.', 'Kho Vercel Blob chưa được cấu hình.',
    'Tên đăng nhập đã có người sử dụng và thông tin xác thực không khớp.', 'Tài khoản vừa được cập nhật. Hãy chạy lại thao tác.'];
  process.stderr.write(`${error instanceof Error && safe.includes(error.message) ? error.message : 'Chưa thể tạo tài khoản chủ sở hữu.'}\n`);
  process.exitCode = 1;
} finally {
  input.close();
  process.stdin.pause();
}
