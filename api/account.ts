import { getDeadline, waitUntil } from '@vercel/functions';
import {
  AccountError, clearAccountSessionCookie, configuredAccounts, isAccountOriginAllowed, type AccountService,
} from '../server/accounts.ts';
import { dailyStudyBudget, isDailyStudyMinutes } from '../content/account.ts';
import { isVstepTarget } from '../content/types.ts';
import { calendarDay, vietnamDay } from '../content/calendar.ts';
import { configuredAccountMailer } from '../server/account-mail.ts';

const noStore = { 'Cache-Control': 'no-store' };
const guest = { user: null, history: [], progress: [] };
const json = (value: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(value, { status, headers: { ...noStore, ...headers } });
const fail = (error: string, status: number, headers?: Record<string, string>) =>
  json({ error }, status, headers);

export function createAccountHandler(serviceFor: () => AccountService | undefined = configuredAccounts, mailFor = configuredAccountMailer) {
  return {
    async fetch(request: Request): Promise<Response> {
      try {
        if (request.method === 'GET') {
          const service = serviceFor();
          return json(service ? await service.state(await service.readSession(request)) : guest);
        }
        if (request.method !== 'POST') return fail('Phương thức không được hỗ trợ.', 405, { Allow: 'GET, POST' });
        if (!isAccountOriginAllowed(request)) return fail('Yêu cầu không đến từ trang luyện thi.', 403);
        if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
          return fail('Yêu cầu cần dùng định dạng JSON.', 415);
        }
        let data: unknown;
        try {
          const raw = await request.text();
          if (Buffer.byteLength(raw) > 2_048) return fail('Yêu cầu quá dài.', 413);
          data = JSON.parse(raw);
        } catch {
          return fail('Yêu cầu không hợp lệ.', 400);
        }
        if (typeof data !== 'object' || data === null || !('action' in data)) return fail('Yêu cầu không hợp lệ.', 400);
        const service = serviceFor();
        if (data.action === 'logout') {
          const cookie = service ? await service.logout(request) : clearAccountSessionCookie(request);
          return json(guest, 200, { 'Set-Cookie': cookie });
        }
        if (data.action === 'set-target') {
          const target = 'target' in data ? data.target : undefined;
          const targetDate = 'targetDate' in data ? data.targetDate : undefined;
          const dailyStudyMinutes = 'dailyStudyMinutes' in data ? data.dailyStudyMinutes : undefined;
          if (target !== undefined && target !== null && !isVstepTarget(target)) return fail('Chọn mục tiêu B1, B2 hoặc C1.', 400);
          if (target === undefined && (targetDate !== undefined || dailyStudyMinutes === undefined)) return fail('Chọn mục tiêu hoặc nhập số phút ôn mỗi ngày.', 400);
          if (targetDate !== undefined && targetDate !== null) {
            if (typeof targetDate !== 'string' || !target) return fail('Chọn bậc và ngày mục tiêu hợp lệ.', 400);
            const day = calendarDay(targetDate);
            if (day === undefined) return fail('Ngày mục tiêu không hợp lệ.', 400);
            if (day < vietnamDay(Date.now())) return fail('Ngày mục tiêu phải từ hôm nay trở đi.', 400);
          }
          if (dailyStudyMinutes !== undefined && !isDailyStudyMinutes(dailyStudyMinutes)) {
            return fail(`Nhập số phút ôn mỗi ngày từ ${dailyStudyBudget.min} đến ${dailyStudyBudget.max}.`, 400);
          }
          if (!service) return fail('Chức năng tài khoản đang tạm gián đoạn.', 503);
          const user = await service.readSession(request);
          if (!user) return fail('Hãy đăng nhập để lưu mục tiêu vào tài khoản.', 401);
          return json(await service.saveTarget(user, target, targetDate, dailyStudyMinutes));
        }
        if (!service) return fail('Chức năng tài khoản đang tạm gián đoạn.', 503);
        const input = data as Record<string, unknown>;
        switch (data.action) {
          case 'register':
          case 'login': {
            const { user, cookie } = await service.authenticate(request, data.action, input.username, input.password, input.email);
            return json(await service.state(user), 200, { 'Set-Cookie': cookie });
          }
          case 'change-password': {
            const { user, cookie } = await service.changePassword(request, input.currentPassword, input.newPassword);
            return json(await service.state(user), 200, { 'Set-Cookie': cookie });
          }
          case 'send-verification': {
            const send = mailFor();
            if (!send) return fail('Gửi email xác minh chưa khả dụng.', 503);
            await service.requestVerification(request, input.email, input.currentPassword, send);
            return json(await service.state(await service.readSession(request)));
          }
          case 'verify-email':
            await service.verifyEmail(request, input.token);
            return json(await service.state(await service.readSession(request)));
          case 'forgot-password': {
            const send = mailFor();
            if (!send) return fail('Gửi email khôi phục chưa khả dụng.', 503);
            const job = service.requestPasswordReset(request, input.email, send).catch((error: unknown) => {
              if (!(error instanceof AccountError && error.status < 500)) console.warn('Account recovery delivery failed.');
            });
            if (getDeadline()) waitUntil(job);
            else await job;
            return json(guest);
          }
          case 'reset-password': {
            await service.resetPassword(request, input.token, input.newPassword);
            const user = await service.readSession(request);
            return json(await service.state(user), 200, user ? undefined : { 'Set-Cookie': clearAccountSessionCookie(request) });
          }
          default:
            return fail('Yêu cầu không hợp lệ.', 400);
        }
      } catch (error) {
        if (error instanceof AccountError) return fail(error.message, error.status, error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : undefined);
        return fail('Không thể kết nối đến dữ liệu tài khoản. Vui lòng thử lại.', 503);
      }
    },
  };
}

export default createAccountHandler();
