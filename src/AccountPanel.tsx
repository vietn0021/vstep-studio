import { CheckCircle2, Eye, EyeOff, History, KeyRound, LogIn, LogOut, Mail, Shield, UserRound, UserRoundPlus } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import type { AccountAction, AccountUser } from '../content/account';
import './account-panel.css';

type EntryMode = 'login' | 'register';
type NavigationMode = EntryMode | 'forgot';
type Mode = NavigationMode | 'reset' | 'verify';
type Props = {
  user: AccountUser | null;
  email?: string;
  emailVerified?: boolean;
  mode: Mode;
  token?: string;
  loading?: boolean;
  onMode: (mode: NavigationMode) => void;
  onSubmit: (mode: EntryMode, usernameOrEmail: string, password: string, email?: string) => Promise<void>;
  onSecurity: (action: AccountAction) => Promise<void>;
  onLogout: () => Promise<void>;
  onHistory: () => void;
};

type FormError = { field?: string; text: string };
const usernamePattern = /^[A-Za-z0-9._-]{3,32}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordHint = 'Từ 10 đến 128 ký tự.';
const maxPasswordInput = 256;
const genericForgot = 'Nếu email này gắn với tài khoản đủ điều kiện, bạn sẽ nhận liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư đến và thư rác.';
const fieldValue = (form: FormData, field: string) => String(form.get(field) ?? '');
const validEmail = (email: string) => email.length <= 254 && emailPattern.test(email);
function validPassword(password: string) {
  const count = Array.from(password).length;
  return count >= 10 && count <= 128;
}

function requestError(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message.trim() ? cause.message : fallback;
}

function useAccountForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError>();
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);

  function rejectField(form: HTMLFormElement, field: string, text: string) {
    setNotice('');
    setError({ field, text });
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement) input.focus();
  }

  function clearField(field: string) {
    if (error?.field === field) setError(undefined);
    if (notice) setNotice('');
  }

  async function send(action: () => Promise<void>, fallback: string, success = '', form?: HTMLFormElement) {
    if (pending) return;
    setError(undefined);
    setNotice('');
    setPending(true);
    try {
      await action();
      form?.reset();
      setVersion(value => value + 1);
      setNotice(success);
    } catch (cause) {
      setError({ text: requestError(cause, fallback) });
    } finally {
      setPending(false);
    }
  }

  return { pending, error, notice, version, send, rejectField, clearField };
}

type FieldProps = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  autoComplete?: string;
  defaultValue?: string;
  maxLength: number;
  hint?: string;
  required?: boolean;
  form: ReturnType<typeof useAccountForm>;
};

function AccountField({ name, label, type = 'text', autoComplete, defaultValue, maxLength, hint, required = true, form }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const invalid = form.error?.field === name;
  const isPassword = type === 'password';
  const input = <input className="work-input" id={id} name={name} type={isPassword && visible ? 'text' : type} defaultValue={defaultValue} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} required={required} maxLength={maxLength} readOnly={form.pending} aria-invalid={invalid || undefined} aria-describedby={invalid || hint ? `${id}-message` : undefined} onChange={() => form.clearField(name)} />;

  return <div className="work-account-field">
    <label htmlFor={id}>{label}</label>
    {isPassword ? <div className="work-account-password">{input}
      <button type="button" className="work-account-reveal" aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`} aria-controls={id} aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button>
    </div> : input}
    {invalid ? <p id={`${id}-message`} className="work-account-field-error" role="alert">{form.error?.text}</p> : hint && <p id={`${id}-message`} className="work-muted work-account-hint">{hint}</p>}
  </div>;
}

function FormFeedback({ form }: { form: ReturnType<typeof useAccountForm> }) {
  return <>
    {form.error && !form.error.field && <p className="work-error" role="alert">{form.error.text}</p>}
    {form.notice && <p className="work-message" role="status">{form.notice}</p>}
  </>;
}

function EntryCard({ icon, heading, description, children }: { icon: ReactNode; heading: string; description: string; children: ReactNode }) {
  return <div className="work-account-card work-account-guest">
    <aside className="work-account-intro"><span className="work-account-intro-icon">{icon}</span><div><h2>{heading}</h2><p>{description}</p></div></aside>
    <div className="work-account-form-panel">{children}</div>
  </div>;
}

function AccountForm({ mode, onMode, onSubmit }: { mode: EntryMode; onMode: Props['onMode']; onSubmit: Props['onSubmit'] }) {
  const form = useAccountForm();
  const registering = mode === 'register';
  const actionLabel = registering ? 'Tạo tài khoản' : 'Đăng nhập';
  const pendingLabel = registering ? 'Đang tạo tài khoản…' : 'Đang đăng nhập…';
  const ActionIcon = registering ? UserRoundPlus : LogIn;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const input = new FormData(element);
    const identifier = fieldValue(input, 'username').trim();
    const password = fieldValue(input, 'password');
    const email = fieldValue(input, 'email').trim();

    if (registering ? !usernamePattern.test(identifier) : !usernamePattern.test(identifier) && !validEmail(identifier)) {
      form.rejectField(element, 'username', registering ? 'Nhập tên người dùng từ 3 đến 32 ký tự, gồm chữ cái A–Z, số, dấu chấm, gạch dưới hoặc gạch ngang.' : 'Nhập tên người dùng hoặc địa chỉ email hợp lệ.');
    } else if (registering && email && !validEmail(email)) {
      form.rejectField(element, 'email', 'Nhập địa chỉ email hợp lệ.');
    } else if (!validPassword(password)) {
      form.rejectField(element, 'password', 'Nhập mật khẩu từ 10 đến 128 ký tự.');
    } else {
      void form.send(() => onSubmit(mode, identifier, password, email || undefined), registering ? 'Chưa tạo được tài khoản. Hãy thử lại.' : 'Chưa đăng nhập được. Hãy thử lại.', '', element);
    }
  }

  return <EntryCard icon={<History size={26} aria-hidden="true" />} heading="Lịch sử luyện tập của bạn" description="Xem lại bài đã nộp và nhận xét trên các thiết bị đăng nhập cùng tài khoản.">
    <h2>{actionLabel}</h2>
    <form className="work-account-form" onSubmit={submit} noValidate aria-busy={form.pending}>
      <AccountField name="username" label={registering ? 'Tên người dùng' : 'Tên người dùng hoặc email'} autoComplete="username" maxLength={registering ? 32 : 254} hint={registering ? '3–32 ký tự. Dùng chữ cái A–Z, số, dấu chấm, gạch dưới hoặc gạch ngang.' : undefined} form={form} />
      {registering && <AccountField name="email" label="Email (không bắt buộc)" type="email" autoComplete="email" maxLength={254} required={false} hint="Xác minh email để dùng địa chỉ này khi đăng nhập hoặc đặt lại mật khẩu." form={form} />}
      <AccountField key={form.version} name="password" label="Mật khẩu" type="password" autoComplete={registering ? 'new-password' : 'current-password'} maxLength={maxPasswordInput} hint={registering ? passwordHint : undefined} form={form} />
      <FormFeedback form={form} />
      <button className="work-button work-account-submit" type="submit" disabled={form.pending}><ActionIcon size={18} aria-hidden="true" /> {form.pending ? pendingLabel : actionLabel}</button>
    </form>
    <span className="work-account-live" role="status">{form.pending ? pendingLabel : ''}</span>
    <div className="work-account-entry-links">
      <p className="work-account-switch">{registering ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <button className="work-account-mode" type="button" onClick={() => onMode(registering ? 'login' : 'register')} disabled={form.pending}>{registering ? 'Đăng nhập' : 'Đăng ký'}</button></p>
      {!registering && <button className="work-account-mode" type="button" onClick={() => onMode('forgot')} disabled={form.pending}>Quên mật khẩu?</button>}
    </div>
  </EntryCard>;
}

function ForgotForm({ onMode, onSecurity }: Pick<Props, 'onMode' | 'onSecurity'>) {
  const form = useAccountForm();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const email = fieldValue(new FormData(element), 'email').trim();
    if (!validEmail(email)) form.rejectField(element, 'email', 'Nhập địa chỉ email hợp lệ.');
    else void form.send(() => onSecurity({ action: 'forgot-password', email }), 'Chưa gửi được yêu cầu. Hãy thử lại.', genericForgot);
  }

  return <EntryCard icon={<KeyRound size={26} aria-hidden="true" />} heading="Khôi phục quyền truy cập" description="Dùng email đã xác minh để nhận liên kết đặt lại mật khẩu.">
    <h2>Quên mật khẩu</h2>
    <form className="work-account-form" onSubmit={submit} noValidate aria-busy={form.pending}>
      <AccountField name="email" type="email" label="Email đã xác minh" autoComplete="email" maxLength={254} form={form} />
      <FormFeedback form={form} />
      <button className="work-button work-account-submit" type="submit" disabled={form.pending}><Mail size={18} aria-hidden="true" /> {form.pending ? 'Đang gửi yêu cầu…' : 'Gửi liên kết đặt lại'}</button>
    </form>
    <button className="work-account-mode work-account-back" type="button" onClick={() => onMode('login')} disabled={form.pending}>Quay lại đăng nhập</button>
  </EntryCard>;
}

function TokenForm({ mode, token, user, loading, onMode, onSecurity }: Pick<Props, 'token' | 'user' | 'loading' | 'onMode' | 'onSecurity'> & { mode: 'reset' | 'verify' }) {
  const form = useAccountForm();
  const verifying = mode === 'verify';
  const heading = verifying ? 'Xác minh email' : 'Đặt lại mật khẩu';
  const pendingLabel = verifying ? 'Đang xác minh…' : 'Đang đặt lại…';
  const backLabel = user ? 'Về tài khoản' : 'Về trang đăng nhập';
  const retryLabel = verifying ? 'Đăng nhập để gửi lại email xác minh' : 'Yêu cầu liên kết đặt lại mới';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || loading) return;
    if (verifying) {
      void form.send(() => onSecurity({ action: 'verify-email', token }), 'Liên kết xác minh chưa dùng được. Hãy mở email mới nhất hoặc gửi lại yêu cầu.', 'Email đã được xác minh. Bạn có thể dùng email này khi đăng nhập.');
      return;
    }
    const element = event.currentTarget;
    const values = new FormData(element);
    const newPassword = fieldValue(values, 'newPassword');
    if (!validPassword(newPassword)) form.rejectField(element, 'newPassword', 'Mật khẩu mới phải có từ 10 đến 128 ký tự.');
    else if (newPassword !== fieldValue(values, 'confirmPassword')) form.rejectField(element, 'confirmPassword', 'Hai mật khẩu chưa khớp.');
    else void form.send(() => onSecurity({ action: 'reset-password', token, newPassword }), 'Liên kết đặt lại chưa dùng được. Bạn có thể yêu cầu liên kết mới.', 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.', element);
  }

  return <EntryCard icon={verifying ? <Mail size={26} aria-hidden="true" /> : <KeyRound size={26} aria-hidden="true" />} heading={verifying ? 'Bảo mật tài khoản' : 'Khôi phục quyền truy cập'} description={verifying ? 'Xác nhận địa chỉ email để đăng nhập và khôi phục mật khẩu.' : 'Chọn mật khẩu mới cho tài khoản đã yêu cầu đặt lại.'}>
    <h2>{form.notice ? 'Đã hoàn tất' : heading}</h2>
    {form.notice ? <><FormFeedback form={form} /><button className="work-button" type="button" onClick={() => onMode('login')}><LogIn size={18} aria-hidden="true" /> {backLabel}</button></>
      : !token ? <><p className="work-error" role="alert">Liên kết này thiếu thông tin xác nhận. Hãy mở lại liên kết trong email mới nhất.</p><button className="work-account-mode work-account-back" type="button" onClick={() => onMode(verifying ? 'login' : 'forgot')}>{retryLabel}</button></>
        : <>
          <form className="work-account-form" onSubmit={submit} noValidate aria-busy={form.pending || loading}>
            {verifying ? <p className="work-muted">Bấm xác nhận để hoàn tất yêu cầu trong email.</p> : <>
              <AccountField name="newPassword" label="Mật khẩu mới" type="password" autoComplete="new-password" maxLength={maxPasswordInput} hint={passwordHint} form={form} />
              <AccountField name="confirmPassword" label="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" maxLength={maxPasswordInput} form={form} />
            </>}
            <FormFeedback form={form} />
            <button className="work-button work-account-submit" type="submit" disabled={form.pending || loading}>{verifying ? <CheckCircle2 size={18} aria-hidden="true" /> : <KeyRound size={18} aria-hidden="true" />} {form.pending ? pendingLabel : verifying ? 'Xác nhận email' : 'Lưu mật khẩu mới'}</button>
          </form>
          <div className="work-account-entry-links">
            <button className="work-account-mode" type="button" onClick={() => onMode('login')} disabled={form.pending}>{backLabel}</button>
            {!verifying && form.error && !form.error.field && <button className="work-account-mode" type="button" onClick={() => onMode('forgot')} disabled={form.pending}>{retryLabel}</button>}
          </div>
        </>}
  </EntryCard>;
}

function PasswordSettings({ onSecurity }: Pick<Props, 'onSecurity'>) {
  const form = useAccountForm();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = new FormData(element);
    const currentPassword = fieldValue(values, 'currentPassword');
    const newPassword = fieldValue(values, 'newPassword');
    if (!validPassword(currentPassword)) form.rejectField(element, 'currentPassword', 'Nhập mật khẩu hiện tại từ 10 đến 128 ký tự.');
    else if (!validPassword(newPassword)) form.rejectField(element, 'newPassword', 'Mật khẩu mới phải có từ 10 đến 128 ký tự.');
    else if (newPassword === currentPassword) form.rejectField(element, 'newPassword', 'Chọn mật khẩu khác với mật khẩu hiện tại.');
    else if (newPassword !== fieldValue(values, 'confirmPassword')) form.rejectField(element, 'confirmPassword', 'Hai mật khẩu mới chưa khớp.');
    else void form.send(() => onSecurity({ action: 'change-password', currentPassword, newPassword }), 'Chưa đổi được mật khẩu. Hãy thử lại.', 'Đã đổi mật khẩu.', element);
  }

  return <details className="work-account-security">
    <summary><KeyRound size={20} aria-hidden="true" /> <strong>Đổi mật khẩu</strong></summary>
    <form className="work-account-form" onSubmit={submit} noValidate aria-busy={form.pending}>
      <div className="work-account-form" key={form.version}>
        <AccountField name="currentPassword" label="Mật khẩu hiện tại" type="password" autoComplete="current-password" maxLength={maxPasswordInput} form={form} />
        <AccountField name="newPassword" label="Mật khẩu mới" type="password" autoComplete="new-password" maxLength={maxPasswordInput} hint={passwordHint} form={form} />
        <AccountField name="confirmPassword" label="Nhập lại mật khẩu mới" type="password" autoComplete="new-password" maxLength={maxPasswordInput} form={form} />
      </div>
      <FormFeedback form={form} />
      <button className="work-button work-account-save" type="submit" disabled={form.pending}>{form.pending ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu'}</button>
    </form>
  </details>;
}

function EmailSettings({ email, emailVerified, onSecurity }: Pick<Props, 'email' | 'emailVerified' | 'onSecurity'>) {
  const form = useAccountForm();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = new FormData(element);
    const nextEmail = fieldValue(values, 'email').trim();
    const currentPassword = fieldValue(values, 'currentPassword');
    if (!validEmail(nextEmail)) form.rejectField(element, 'email', 'Nhập địa chỉ email hợp lệ.');
    else if (emailVerified && nextEmail.toLowerCase() === email?.toLowerCase()) form.rejectField(element, 'email', 'Địa chỉ này đã được xác minh. Nhập email mới nếu muốn thay đổi.');
    else if (!validPassword(currentPassword)) form.rejectField(element, 'currentPassword', 'Nhập mật khẩu hiện tại từ 10 đến 128 ký tự để xác nhận.');
    else void form.send(() => onSecurity({ action: 'send-verification', email: nextEmail, currentPassword }), 'Chưa gửi được email xác minh. Hãy thử lại.', 'Đã gửi liên kết xác minh. Mở email mới nhất và bấm xác nhận.', element);
  }

  const title = emailVerified ? 'Đổi email đã liên kết' : email ? 'Xác minh email' : 'Liên kết email';
  return <details className="work-account-security">
    <summary><Mail size={20} aria-hidden="true" /><strong>{title}</strong><span className="work-account-email-state" data-verified={emailVerified || undefined}>{emailVerified ? 'Đã xác minh' : email ? 'Chưa xác minh' : 'Chưa liên kết'}</span></summary>
    <form className="work-account-form" onSubmit={submit} noValidate aria-busy={form.pending}>
      <AccountField key={email} name="email" label={emailVerified ? 'Email mới' : 'Địa chỉ email'} type="email" defaultValue={emailVerified ? undefined : email} autoComplete="email" maxLength={254} hint="Bạn sẽ nhận liên kết để xác minh địa chỉ này." form={form} />
      <AccountField key={form.version} name="currentPassword" label="Mật khẩu hiện tại" type="password" autoComplete="current-password" maxLength={maxPasswordInput} form={form} />
      <FormFeedback form={form} />
      <button className="work-button work-account-save" type="submit" disabled={form.pending}>{form.pending ? 'Đang gửi…' : 'Gửi email xác minh'}</button>
    </form>
  </details>;
}

function AccountProfile({ user, email, emailVerified, onSecurity, onLogout, onHistory }: Pick<Props, 'email' | 'emailVerified' | 'onSecurity' | 'onLogout' | 'onHistory'> & { user: AccountUser }) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    if (signingOut) return;
    setError('');
    setSigningOut(true);
    try { await onLogout(); }
    catch (cause) { setError(requestError(cause, 'Chưa đăng xuất được. Hãy thử lại.')); }
    finally { setSigningOut(false); }
  }

  return <>
    <div className="work-account-card work-account-profile">
      <div className="work-account-profile-main"><span className="work-heading-icon"><UserRound size={25} aria-hidden="true" /></span><div><p className="work-muted">Tên người dùng</p><h2>{user.username}</h2>{email && <p className="work-muted work-account-email-address">{email}</p>}</div></div>
      <div className="work-actions"><button className="work-button" type="button" onClick={onHistory} disabled={signingOut}><History size={18} aria-hidden="true" /> Lịch sử luyện tập</button><button className="work-button work-secondary" type="button" onClick={() => void signOut()} disabled={signingOut}><LogOut size={18} aria-hidden="true" /> {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</button></div>
      <span className="work-account-live" role="status">{signingOut ? 'Đang đăng xuất…' : ''}</span>
      {error && <p className="work-error" role="alert">{error}</p>}
    </div>
    <section className="work-account-card work-account-security-panel" aria-labelledby="work-account-security-title">
      <h2 id="work-account-security-title"><Shield size={20} aria-hidden="true" /> Bảo mật tài khoản</h2>
      <EmailSettings email={email} emailVerified={emailVerified} onSecurity={onSecurity} />
      <PasswordSettings onSecurity={onSecurity} />
    </section>
  </>;
}

export default function AccountPanel({ user, email, emailVerified, mode, token, loading, onMode, onSubmit, onSecurity, onLogout, onHistory }: Props) {
  const titleId = useId();
  let body: ReactNode;
  if (mode === 'verify' || mode === 'reset') body = <TokenForm key={`${mode}/${token ?? ''}`} mode={mode} token={token} user={user} loading={loading} onMode={onMode} onSecurity={onSecurity} />;
  else if (loading) body = <div className="work-panel work-empty" role="status">Đang kiểm tra phiên đăng nhập…</div>;
  else if (mode === 'forgot') body = <ForgotForm onMode={onMode} onSecurity={onSecurity} />;
  else if (user) body = <AccountProfile key={user.id} user={user} email={email} emailVerified={emailVerified} onSecurity={onSecurity} onLogout={onLogout} onHistory={onHistory} />;
  else body = <AccountForm key={mode} mode={mode} onMode={onMode} onSubmit={onSubmit} />;

  return <section className="work-stack work-account" aria-labelledby={titleId}>
    <header className="work-heading"><span className="work-heading-icon"><UserRound size={23} aria-hidden="true" /></span><h1 id={titleId}>Tài khoản</h1></header>
    {body}
  </section>;
}
