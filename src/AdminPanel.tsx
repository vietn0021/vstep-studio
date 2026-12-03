import { FileText, Shield, Users } from 'lucide-react';
import { useState } from 'react';
import type { AccountUser } from '../content/account';
import AdminAccountsPanel from './admin-accounts';
import AdminExamsPanel from './admin-exams';
import './admin-panel.css';

export default function AdminPanel({ user, onCatalogChange }: { user: AccountUser; onCatalogChange?: () => void }) {
  const [section, setSection] = useState<'exams' | 'accounts'>('exams');
  const canManageAccounts = user.owner || user.role === 'admin';
  const canEdit = canManageAccounts || user.role === 'editor';
  if (!canEdit) return <section className="work-panel work-empty" aria-labelledby="admin-title"><h1 id="admin-title">Quản trị</h1><p>Tài khoản này chưa có quyền quản trị.</p></section>;
  const accountsOpen = canManageAccounts && section === 'accounts';

  return <div className="work-stack admin-dashboard">
    <header className="work-heading"><span className="work-heading-icon"><Shield size={24} aria-hidden="true" /></span><div><h1>Quản trị VSTEP Studio</h1><p>{canManageAccounts ? 'Quản lý bộ đề và quyền tài khoản.' : 'Soạn nội dung và lưu bản nháp cho từng bộ đề.'}</p></div></header>
    {canManageAccounts && <div className="admin-tab-list" role="group" aria-label="Chọn mục quản trị">
      <button type="button" className="work-button work-secondary" aria-pressed={!accountsOpen} onClick={() => setSection('exams')}><FileText size={18} aria-hidden="true" /> Bộ đề</button>
      <button type="button" className="work-button work-secondary" aria-pressed={accountsOpen} onClick={() => setSection('accounts')}><Users size={18} aria-hidden="true" /> Tài khoản</button>
    </div>}
    {accountsOpen ? <AdminAccountsPanel user={user} /> : <AdminExamsPanel user={user} onCatalogChange={onCatalogChange} />}
  </div>;
}
