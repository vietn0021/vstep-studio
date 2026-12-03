import { ArrowLeft, ArrowRight, Search, UserRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { accountRoles, type AccountRole, type AccountUser, type AdminAccount } from '../content/account';
import { adminRequest, describeError, postAdmin } from './admin-client';

const roleNames = { learner: 'Học viên', editor: 'Biên tập viên', admin: 'Quản trị viên' } satisfies Record<AccountRole, string>;
type AccountList = { accounts: AdminAccount[]; cursor?: string };

function AccountRow({ account, user, onSaved }: { account: AdminAccount; user: AccountUser; onSaved: (account: AdminAccount) => void }) {
  const [role, setRole] = useState(account.role);
  const [disabled, setDisabled] = useState(account.disabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const protectedAccount = account.owner || account.id === user.id || (!user.owner && account.role === 'admin');
  const roles = user.owner ? accountRoles : accountRoles.filter(value => value !== 'admin');
  const changed = role !== account.role || disabled !== account.disabled;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || busy || protectedAccount) return;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const { account: updated } = await postAdmin<{ account: AdminAccount }>('admin-accounts', { username: account.username, role, disabled });
      onSaved(updated);
      setSaved(true);
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  }

  return <form className="admin-account-row" onSubmit={event => void save(event)} aria-label={`Quyền của ${account.username}`}>
    <div className="admin-account-name"><UserRound size={18} aria-hidden="true" /><div><strong>{account.username}</strong><p className="work-muted">{account.owner ? 'Chủ sở hữu' : roleNames[account.role]} · {account.disabled ? 'Đã khóa' : 'Đang hoạt động'}</p></div></div>
    {protectedAccount ? <p className="work-muted admin-account-restriction">{account.id === user.id ? 'Tài khoản của bạn' : account.owner ? 'Tài khoản chủ sở hữu' : 'Chủ sở hữu quản lý quyền này'}</p> : <>
      <label className="admin-field">Vai trò
        <select className="work-input" value={role} disabled={busy} onChange={event => { setRole(event.target.value as AccountRole); setSaved(false); }}>
          {roles.map(value => <option key={value} value={value}>{roleNames[value]}</option>)}
        </select>
      </label>
      <label className="admin-field">Trạng thái
        <select className="work-input" value={disabled ? 'locked' : 'active'} disabled={busy} onChange={event => { setDisabled(event.target.value === 'locked'); setSaved(false); }}>
          <option value="active">Đang hoạt động</option><option value="locked">Đã khóa</option>
        </select>
      </label>
      <button className="work-button work-secondary" type="submit" disabled={!changed || busy}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
    </>}
    {error && <p className="work-error admin-wide" role="alert">{error}</p>}
    {saved && <p className="work-message admin-wide" role="status">Đã lưu quyền và trạng thái của {account.username}.</p>}
  </form>;
}

export default function AdminAccountsPanel({ user }: { user: AccountUser }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<(string | undefined)[]>([undefined]);
  const [list, setList] = useState<AccountList>();
  const [error, setError] = useState('');
  const [inputError, setInputError] = useState('');
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const queryParams = new URLSearchParams({ q: query });
    const cursor = page.at(-1);
    if (cursor) queryParams.set('cursor', cursor);
    adminRequest<AccountList>(`admin-accounts?${queryParams}`, { signal: controller.signal })
      .then(response => { setList(response); setLoading(false); })
      .catch(failure => { if (!controller.signal.aborted) { setError(describeError(failure)); setLoading(false); } });
    return () => controller.abort();
  }, [query, page, request]);

  function load() {
    setError('');
    setLoading(true);
    setRequest(value => value + 1);
  }

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = search.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{0,32}$/.test(name)) {
      setInputError('Dùng chữ A–Z, số, dấu chấm, gạch ngang hoặc gạch dưới.');
      return;
    }
    setInputError('');
    setQuery(name);
    setPage([undefined]);
    load();
  }

  return <section className="work-panel work-stack admin-accounts" aria-labelledby="admin-accounts-title">
    <div><h2 id="admin-accounts-title">Tài khoản</h2><p className="work-muted">Thay đổi vai trò hoặc khóa đăng nhập. Lịch sử luyện tập được giữ khi tài khoản bị khóa.</p></div>
    <form className="admin-search" onSubmit={find}>
      <label className="admin-field">Tên người dùng <input className="work-input" type="search" maxLength={32} value={search} onChange={event => { setSearch(event.target.value); setInputError(''); }} aria-invalid={Boolean(inputError)} aria-describedby={inputError ? 'admin-account-search-error' : undefined} /></label>
      <button type="submit" className="work-button work-secondary" disabled={loading}><Search size={17} aria-hidden="true" /> Tìm tài khoản</button>
      {inputError && <p className="work-error admin-wide" role="alert" id="admin-account-search-error">{inputError}</p>}
    </form>
    {loading ? <p role="status">Đang tải tài khoản…</p> : error ? <div className="work-actions"><p className="work-error" role="alert">{error}</p><button type="button" className="work-button work-secondary" onClick={load}>Thử lại</button></div>
      : list?.accounts.length ? <div className="admin-accounts-list">{list.accounts.map(entry => <AccountRow key={entry.id} account={entry} user={user} onSaved={updated => setList(previous => previous && ({ ...previous, accounts: previous.accounts.map(row => row.id === updated.id ? updated : row) }))} />)}</div>
        : <p className="work-muted">Không tìm thấy tài khoản.</p>}
    {(page.length > 1 || list?.cursor) && <div className="work-actions" aria-label="Phân trang tài khoản">
      <button type="button" className="work-button work-secondary" disabled={loading || page.length < 2} onClick={() => { setPage(previous => previous.slice(0, -1)); load(); }}><ArrowLeft size={17} aria-hidden="true" /> Trang trước</button>
      <span className="work-muted">Trang {page.length}</span>
      <button type="button" className="work-button work-secondary" disabled={loading || !list?.cursor} onClick={() => { setPage(previous => [...previous, list?.cursor]); load(); }}>Trang sau <ArrowRight size={17} aria-hidden="true" /></button>
    </div>}
  </section>;
}
