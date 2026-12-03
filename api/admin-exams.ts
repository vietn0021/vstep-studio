import { adminExamRequestLimit } from '../content/admin-exams.ts';
import { isAccountOriginAllowed, readSession } from '../server/accounts.ts';
import { configuredExamStore, ExamStoreError, parseExamChange, type ExamStore } from '../server/exam-store.ts';

export { adminExamRequestLimit } from '../content/admin-exams.ts';

const json = (value: unknown, status = 200, extra?: Record<string, string>) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...extra } });
const fail = (error: string, status: number, extra?: Record<string, string>) => json({ error }, status, extra);

async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > adminExamRequestLimit) throw new ExamStoreError(413, 'Nội dung đề vượt quá 512 KB.');
  const reader = request.body?.getReader();
  if (!reader) throw new ExamStoreError(400, 'Yêu cầu cần có dữ liệu đề.');
  const decode = new TextDecoder();
  let bytes = 0;
  let raw = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > adminExamRequestLimit) {
        void reader.cancel().catch(() => {});
        throw new ExamStoreError(413, 'Nội dung đề vượt quá 512 KB.');
      }
      raw += decode.decode(value, { stream: true });
    }
    return JSON.parse(raw + decode.decode());
  } catch (error) {
    if (error instanceof ExamStoreError) throw error;
    throw new ExamStoreError(400, 'Yêu cầu không phải JSON hợp lệ.');
  } finally {
    reader.releaseLock();
  }
}

export function createAdminExamHandler({
  userFor = readSession,
  storeFor = configuredExamStore,
}: { userFor?: typeof readSession; storeFor?: () => ExamStore | undefined } = {}) {
  return {
    async fetch(request: Request): Promise<Response> {
      if (request.method !== 'GET' && request.method !== 'POST') return fail('Phương thức không được hỗ trợ.', 405, { Allow: 'GET, POST' });
      if (request.headers.get('sec-fetch-site') === 'cross-site' || (request.method === 'POST' && !isAccountOriginAllowed(request))) {
        return fail('Yêu cầu không đến từ trang luyện thi.', 403);
      }
      try {
        const user = await userFor(request);
        if (!user) return fail('Hãy đăng nhập để quản lý đề.', 401);
        if (user.role !== 'editor' && user.role !== 'admin') return fail('Tài khoản chưa có quyền quản lý đề.', 403);
        const store = storeFor();
        if (!store) return fail('Kho đề tùy chỉnh đang tạm gián đoạn.', 503);

        if (request.method === 'GET') {
          const rawId = new URL(request.url).searchParams.get('id');
          if (rawId === null) return json({ exams: await store.list() });
          const id = Number(rawId);
          if (!/^[1-9]\d*$/.test(rawId) || !Number.isSafeInteger(id)) return fail('Mã đề không hợp lệ.', 400);
          const exam = await store.find(id, true);
          return exam ? json({ exam }) : fail('Không tìm thấy đề tùy chỉnh.', 404);
        }

        if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          return fail('Yêu cầu cần dùng định dạng JSON.', 415);
        }
        const data = await readJson(request);
        if (data && typeof data === 'object' && 'action' in data && data.action !== 'save' && user.role !== 'admin') {
          return fail('Chỉ quản trị viên được xuất bản, lưu trữ hoặc khôi phục đề.', 403);
        }
        const change = parseExamChange(data);
        return json({ exam: await store.change(change) }, change.action === 'save' && change.id === undefined ? 201 : 200);
      } catch (error) {
        if (error instanceof ExamStoreError) return fail(error.message, error.status);
        return fail('Không thể kết nối đến kho đề tùy chỉnh. Hãy thử lại.', 503);
      }
    },
  };
}

export default createAdminExamHandler();
