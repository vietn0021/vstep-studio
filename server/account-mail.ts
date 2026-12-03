import nodemailer from 'nodemailer';
import type { AccountMailKind, SendAccountMail } from '../content/account.ts';

const productionUrl = 'https://vstep-studio.vercel.app';

export function accountMailMessage(origin: string, kind: AccountMailKind, token: string) {
  const link = new URL('/', origin);
  const reset = kind === 'reset-password';
  link.hash = `account/${reset ? 'reset' : 'verify'}/${encodeURIComponent(token)}`;
  const action = reset ? 'đặt lại mật khẩu' : 'xác minh địa chỉ email';
  const subject = reset ? 'Đặt lại mật khẩu VSTEP Studio' : 'Xác minh email VSTEP Studio';
  const text = `Mở liên kết sau để ${action} cho tài khoản VSTEP Studio của bạn.\n\n${link.href}\n\nLiên kết dùng một lần và hết hạn sau ${reset ? 20 : 30} phút.\n\nNếu bạn chưa yêu cầu thao tác này, bạn có thể bỏ qua email.`;
  return { subject, text };
}

export function configuredAccountMailer(): SendAccountMail | undefined {
  let origin: URL;
  try {
    origin = new URL(process.env.VSTEP_PUBLIC_URL || productionUrl);
    if (origin.protocol !== 'https:' || origin.username || origin.password) return;
  } catch {
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.VSTEP_EMAIL_FROM?.trim();
  if (apiKey && from) return async (kind, email, token) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], ...accountMailMessage(origin.origin, kind, token) }),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Account mail delivery failed.');
  };

  const user = process.env.VSTEP_SMTP_USER?.trim();
  const pass = process.env.VSTEP_SMTP_APP_PASSWORD?.replace(/\s/g, '');
  if (!user || !pass) return;
  return async (kind, email, token) => {
    const transport = nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 8000,
      disableFileAccess: true, disableUrlAccess: true,
    });
    try {
      await transport.sendMail({ from: { name: 'VSTEP Studio', address: user }, to: [{ name: '', address: email }], ...accountMailMessage(origin.origin, kind, token) });
    } catch {
      throw new Error('Account mail delivery failed.');
    } finally {
      transport.close();
    }
  };
}
