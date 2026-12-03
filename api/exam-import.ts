import { configuredBlobStorage, isAccountOriginAllowed, readSession } from '../server/accounts.ts';
import { configuredExamImportModel, groundExamImport, type ExamImportInput } from '../server/exam-import.ts';
import { ExamStoreError } from '../server/exam-store.ts';

export const examImportRequestLimit = 384_000;
const json = (value: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (error: string, status: number, headers?: Record<string, string>) => json({ error }, status, headers);

function parseInput(value: unknown): ExamImportInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ExamStoreError(400, 'Yêu cầu cần nội dung một bộ đề.');
  const { text, answerText, title } = value as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim()) throw new ExamStoreError(400, 'Chưa có văn bản đề để nhận diện.');
  if (text.length > 110_000 || (typeof answerText === 'string' && answerText.length > 30_000)) {
    throw new ExamStoreError(413, 'Văn bản quá dài. Hãy chọn đúng trang của một bộ đề.');
  }
  if ((answerText !== undefined && typeof answerText !== 'string') || (title !== undefined && (typeof title !== 'string' || title.length > 180))) {
    throw new ExamStoreError(400, 'Tên đề hoặc văn bản đáp án không hợp lệ.');
  }
  return { text: text.trim(), answerText: answerText?.trim() || undefined, title: title?.trim() || undefined };
}

async function reserveImport(userId: string) {
  const store = configuredBlobStorage();
  if (!store) throw new ExamStoreError(503, 'Chưa thể kiểm tra lượt AI nâng cao. Bạn vẫn có thể nhận diện trên máy.');
  const date = new Date().toISOString().slice(0, 10);
  const path = `vstep/v1/limits/exam-import-ai/${date}.json`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const existing = await store.read(path);
    const used = existing ? JSON.parse(existing.body) as Record<string, number> : {};
    const count = used[userId] ?? 0;
    if (count >= 4 || Object.values(used).reduce((total, n) => total + n, 0) >= 10) {
      throw new ExamStoreError(429, 'Đã hết lượt AI nâng cao hôm nay. Bạn vẫn có thể nhận diện tài liệu trên máy.');
    }
    if (await store.write(path, JSON.stringify({ ...used, [userId]: count + 1 }), { ifMatch: existing?.etag, ttlDays: 2 })) return;
  }
  throw new ExamStoreError(503, 'AI nâng cao đang bận. Hãy thử lại hoặc dùng nhận diện trên máy.');
}

export function createExamImportHandler({ userFor = readSession, modelFor = configuredExamImportModel, reserve = reserveImport } = {}) {
  return {
    async fetch(request: Request) {
      if (request.method !== 'GET' && request.method !== 'POST') return fail('Phương thức không được hỗ trợ.', 405, { Allow: 'GET, POST' });
      if (request.headers.get('sec-fetch-site') === 'cross-site' || (request.method === 'POST' && !isAccountOriginAllowed(request))) {
        return fail('Yêu cầu không đến từ trang luyện thi.', 403);
      }
      try {
        const user = await userFor(request);
        if (!user) return fail('Hãy đăng nhập để nhập đề.', 401);
        if (user.role !== 'admin' && user.role !== 'editor') return fail('Tài khoản chưa có quyền nhập đề.', 403);
        const model = modelFor();
        if (request.method === 'GET') return json({ available: Boolean(model) });
        if (!model) return fail('AI nâng cao chưa khả dụng. Hãy dùng nhận diện trên máy.', 503);
        if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail('Yêu cầu cần dữ liệu JSON.', 415);
        if (Number(request.headers.get('content-length')) > examImportRequestLimit) return fail('Tài liệu vượt giới hạn dung lượng.', 413);
        const body = await request.text();
        if (Buffer.byteLength(body) > examImportRequestLimit) return fail('Tài liệu vượt giới hạn dung lượng.', 413);
        let decoded: unknown;
        try { decoded = JSON.parse(body); } catch { return fail('Yêu cầu không phải JSON hợp lệ.', 400); }
        const input = parseInput(decoded);
        await reserve(user.id);
        return json(groundExamImport(await model(input, request.signal), input));
      } catch (error) {
        if (error instanceof ExamStoreError) return fail(error.message, error.status);
        return fail('Chưa thể kết nối AI nâng cao. Hãy thử lại hoặc dùng nhận diện trên máy.', 503);
      }
    },
  };
}

export default createExamImportHandler();
