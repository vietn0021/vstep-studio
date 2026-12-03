import { accountRoles, type AccountRole } from '../content/account.ts';
import { AccountError, configuredAccounts, isAccountOriginAllowed, type AccountService } from '../server/accounts.ts';

const json = (value: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (error: string, status: number, headers?: Record<string, string>) => json({ error }, status, headers);
const isRole = (value: unknown): value is AccountRole => accountRoles.some((role) => role === value);

export function createAdminAccountsHandler(serviceFor: () => AccountService | undefined = configuredAccounts) {
  return {
    async fetch(request: Request): Promise<Response> {
      try {
        if (request.method !== 'GET' && request.method !== 'POST') {
          return fail('Phương thức không được hỗ trợ.', 405, { Allow: 'GET, POST' });
        }
        const service = serviceFor();
        if (!service) return fail('Chức năng quản trị tài khoản đang tạm gián đoạn.', 503);
        if (request.method === 'GET') {
          const { searchParams } = new URL(request.url);
          const query = (searchParams.get('q') ?? '').trim().toLowerCase();
          const cursor = searchParams.get('cursor') || undefined;
          if (!/^[a-z0-9_.-]{0,32}$/.test(query) || (cursor && (cursor.length > 2048 || /\s/.test(cursor)))) {
            return fail('Thông tin tìm kiếm hoặc phân trang không hợp lệ.', 400);
          }
          return json(await service.listAdminAccounts(request, query, cursor));
        }

        if (!isAccountOriginAllowed(request)) return fail('Yêu cầu không đến từ trang luyện thi.', 403);
        if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          return fail('Yêu cầu cần dùng định dạng JSON.', 415);
        }
        let data: unknown;
        try {
          const raw = await request.text();
          if (Buffer.byteLength(raw) > 2048) return fail('Yêu cầu quá dài.', 413);
          data = JSON.parse(raw);
        } catch {
          return fail('Yêu cầu không hợp lệ.', 400);
        }
        if (typeof data !== 'object' || data === null || Array.isArray(data) ||
          !('username' in data) || typeof data.username !== 'string' || !/^[A-Za-z0-9_.-]{3,32}(?![\s\S])/.test(data.username) ||
          !('role' in data) || !isRole(data.role) || !('disabled' in data) || typeof data.disabled !== 'boolean' ||
          Object.keys(data).some((key) => key !== 'username' && key !== 'role' && key !== 'disabled')) {
          return fail('Tên tài khoản, vai trò hoặc trạng thái không hợp lệ.', 400);
        }
        const account = await service.updateAdminAccount(request, {
          username: data.username.toLowerCase(), role: data.role, disabled: data.disabled,
        });
        return json({ account });
      } catch (error) {
        if (error instanceof AccountError) {
          return fail(error.message, error.status, error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : undefined);
        }
        return fail('Không thể kết nối đến dữ liệu tài khoản. Vui lòng thử lại.', 503);
      }
    },
  };
}

export default createAdminAccountsHandler();
