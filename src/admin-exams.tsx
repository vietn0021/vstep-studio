import { Archive, ArrowLeft, BookOpen, Download, FileInput, FilePlus2, FileText, Headphones, Mic, PencilLine, Plus, RotateCcw, Save, Send, Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { AccountUser } from '../content/account';
import { adminExamRequestLimit, type DraftGroup, type DraftQuestion, type DraftTask, type ExamDraft, type ManagedExam, type ManagedExamChange, type ManagedExamStatus, type ManagedExamSummary } from '../content/admin-exams';
import { AdminRequestError, adminRequest, describeError, postAdmin } from './admin-client';
import { audioMime, limits, maxAudioBytes, openMinimums, readDraft, validAudioUrl } from './admin-draft';
import { alphabet } from './study';

type SkillTab = keyof typeof openMinimums | 'listening' | 'reading';
type Edit = { exam?: ManagedExam; content: ExamDraft; dirty: boolean };
type Stage = 'archive' | 'publish' | 'restore';
const tabs = [
  ['listening', 'Nghe', Headphones], ['reading', 'Đọc', BookOpen], ['writing', 'Viết', PencilLine], ['speaking', 'Nói', Mic],
] as const;
const statusNames = { draft: 'Bản nháp', published: 'Đã công bố', archived: 'Đã lưu trữ' } satisfies Record<ManagedExamStatus, string>;
const ExamImportPanel = lazy(() => import('./ExamImportPanel'));
const stages = {
  publish: { label: 'Công bố đề', icon: Send, note: 'Đề sẽ xuất hiện trong ngân hàng đề cho người học.' },
  archive: { label: 'Lưu trữ đề', icon: Archive, note: 'Đề sẽ được ẩn khỏi ngân hàng. Kết quả đã nộp được giữ lại.' },
  restore: { label: 'Khôi phục đề', icon: RotateCcw, note: 'Đề sẽ xuất hiện trở lại trong ngân hàng đề.' },
};

function setAt<T>(list: T[], index: number, item: T) {
  return list.map((current, i) => i === index ? item : current);
}

function getEdit(key: string): Edit | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    const data = JSON.parse(raw) as Edit;
    if (!data.dirty) return;
    return { ...data, content: readDraft(data.content) };
  } catch { return; }
}

function downloadDraft(draft: ExamDraft, filename: string) {
  const file = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1500);
}

function Field({ label, value, onChange, max, multiline, rows = 3, suffix }: { label: string; value: string; onChange: (value: string) => void; max: number; multiline?: boolean; rows?: number; suffix?: ReactNode }) {
  return <label className="admin-field">{label}
    {multiline ? <textarea className="work-input admin-textarea" rows={rows} maxLength={max} value={value} onChange={event => onChange(event.target.value)} />
      : <input className="work-input" value={value} maxLength={max} onChange={event => onChange(event.target.value)} />}
    {suffix}
  </label>;
}

function QuestionEditor({ value, number, initialOpen, onChange }: { value: DraftQuestion; number: number; initialOpen: boolean; onChange: (question: DraftQuestion) => void }) {
  const options = value.options.map(option => option.trim().toLowerCase());
  const ready = value.prompt.trim() && options.every(Boolean) && new Set(options).size === 4 && value.answer >= 0;
  return <details className="admin-question" open={initialOpen || undefined}>
    <summary><strong>Câu {number}</strong><span>{value.prompt ? value.prompt : 'Chưa nhập nội dung'}</span>{ready && <span className="admin-status" data-status="published">Đủ nội dung</span>}</summary>
    <div className="admin-fields">
      <Field label="Câu hỏi" value={value.prompt} max={limits.question} multiline onChange={prompt => onChange({ ...value, prompt })} />
      <div className="admin-grid-2">{value.options.map((option, index) => <Field key={index} label={`Lựa chọn ${alphabet[index]}`} value={option} max={limits.option} onChange={next => onChange({ ...value, options: setAt(value.options, index, next) })} />)}</div>
      <div className="admin-grid-2"><label className="admin-field">Đáp án đúng <select className="work-input" value={value.answer} onChange={event => onChange({ ...value, answer: Number(event.target.value) })}>
        <option value={-1}>Chưa chọn đáp án</option>{alphabet.map((letter, index) => <option key={letter} value={index}>{letter}</option>)}
      </select></label><Field label="Dạng câu hỏi (không bắt buộc)" value={value.tag} max={limits.tag} onChange={tag => onChange({ ...value, tag })} /></div>
      <Field label="Giải thích đáp án và lỗi sai (không bắt buộc)" value={value.explanation} max={limits.explanation} multiline onChange={explanation => onChange({ ...value, explanation })} />
    </div>
  </details>;
}

function GroupEditor({ value, skill, index, onChange, onAudio, uploading }: { value: DraftGroup; skill: 'listening' | 'reading'; index: number; onChange: (group: DraftGroup) => void; onAudio: (file: File) => void; uploading: boolean }) {
  const audioUrl = value.audio?.trim() ?? '';
  const firstQuestion = skill === 'reading' ? index * 10 : index < 8 ? index : index < 11 ? 8 + (index - 8) * 4 : 20 + (index - 11) * 5;
  return <div className="admin-fields admin-skill-editor">
    <Field label="Tiêu đề đoạn" value={value.title} max={limits.title} onChange={title => onChange({ ...value, title })} />
    <Field label={skill === 'listening' ? 'Bản chép đoạn nghe (không bắt buộc)' : 'Nội dung bài đọc'} value={value.text} max={limits.passage} multiline rows={7} onChange={text => onChange({ ...value, text })} />
    {skill === 'listening' && <div className="admin-audio admin-fields">
      <Field label="Đường dẫn âm thanh HTTPS" value={value.audio ?? ''} max={limits.audio} onChange={audio => onChange({ ...value, audio })}
        suffix={audioUrl && !validAudioUrl(audioUrl) ? <span className="work-error">Dùng liên kết HTTPS hoặc chọn tệp âm thanh.</span> : undefined} />
      <label className="admin-field">Tải một tệp âm thanh lên <input className="work-input" type="file" accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.ogg" disabled={uploading} onChange={event => {
        const file = event.target.files?.[0];
        if (file) onAudio(file);
        event.target.value = '';
      }} /><span className="work-muted">MP3, WAV, M4A hoặc OGG, tối đa 3,5 MB mỗi đoạn.</span></label>
      {audioUrl && validAudioUrl(audioUrl) && <audio controls preload="none" src={audioUrl} aria-label={`Nghe thử đoạn ${index + 1}`} />}
    </div>}
    <div className="admin-fields">{value.questions.map((question, i) => <QuestionEditor key={i} value={question} number={firstQuestion + i + 1} initialOpen={i === 0} onChange={next => onChange({ ...value, questions: setAt(value.questions, i, next) })} />)}</div>
  </div>;
}

function LineList({ label, value, onChange }: { label: string; value: string[]; onChange: (value: string[]) => void }) {
  const [input, setInput] = useState(value.join('\n'));
  const lines = input.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const invalid = lines.length > limits.list || lines.some(line => line.length > limits.option);
  return <label className="admin-field">{label}<textarea className="work-input admin-textarea" rows={3} value={input} aria-invalid={invalid} onChange={event => {
    setInput(event.target.value);
    onChange(event.target.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
  }} /><span className={invalid ? 'work-error' : 'work-muted'}>Mỗi dòng một mục, tối đa {limits.list} mục và {limits.option} ký tự mỗi mục.</span></label>;
}

function TaskEditor({ value, skill, index, onChange }: { value: DraftTask; skill: 'writing' | 'speaking'; index: number; onChange: (task: DraftTask) => void }) {
  return <div className="admin-fields admin-skill-editor">
    <div className="admin-grid-2"><Field label="Tiêu đề" value={value.title} max={limits.title} onChange={title => onChange({ ...value, title })} />
      <label className="admin-field">{skill === 'writing' ? 'Số từ yêu cầu' : 'Mốc số từ luyện nói'}
        <input className="work-input" type="number" min={skill === 'writing' ? openMinimums.writing[index] : 1} max={6500} value={skill === 'writing' ? openMinimums.writing[index] : value.minimum || ''}
          readOnly={skill === 'writing'} onChange={event => onChange({ ...value, minimum: event.target.valueAsNumber || 0 })} />
      </label></div>
    <Field label="Yêu cầu của đề" value={value.prompt} max={limits.prompt} multiline rows={6} onChange={prompt => onChange({ ...value, prompt })} />
    <div className="admin-grid-2"><LineList label="Ý cần triển khai (không bắt buộc)" value={value.cues} onChange={cues => onChange({ ...value, cues })} /><LineList label="Gợi ý luyện tập và tự sửa (không bắt buộc)" value={value.tips} onChange={tips => onChange({ ...value, tips })} /></div>
    <Field label="Bài mẫu (không bắt buộc)" value={value.model} max={limits.model} multiline rows={7} onChange={model => onChange({ ...value, model })} />
  </div>;
}

export default function AdminExamsPanel({ user, onCatalogChange }: { user: AccountUser; onCatalogChange?: () => void }) {
  const bufferKey = `vstep.admin-exam.${user.id}`;
  const [edit, setEdit] = useState(() => getEdit(bufferKey));
  const [list, setList] = useState<ManagedExamSummary[]>();
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');
  const [request, setRequest] = useState(0);
  const [filter, setFilter] = useState<ManagedExamStatus | 'all'>('all');
  const [skill, setSkill] = useState<SkillTab>('listening');
  const [editorVersion, setEditorVersion] = useState(0);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [confirm, setConfirm] = useState<Stage>();
  const [discard, setDiscard] = useState(false);
  const [importing, setImporting] = useState(false);
  const canPublish = user.role === 'admin' || user.owner;

  useEffect(() => {
    const controller = new AbortController();
    adminRequest<{ exams: ManagedExamSummary[] }>('admin-exams', { signal: controller.signal }).then(({ exams }) => {
      setList(exams);
      setLoadingList(false);
    }).catch(failure => {
      if (!controller.signal.aborted) { setListError(describeError(failure)); setLoadingList(false); }
    });
    return () => controller.abort();
  }, [request]);

  function updateEdit(next: Edit | undefined) {
    setEdit(next);
    try {
      if (next?.dirty) sessionStorage.setItem(bufferKey, JSON.stringify(next));
      else sessionStorage.removeItem(bufferKey);
    } catch { /* The editor still holds the current work in memory. */ }
  }

  function resetMessages() {
    setError(''); setNotice(''); setConfirm(undefined); setDiscard(false); setStale(false);
  }

  function openNew() {
    resetMessages();
    setSkill('listening'); setSectionIndex(0);
    updateEdit({ content: readDraft(), dirty: false });
  }

  function applyImported(draft: ExamDraft) {
    resetMessages();
    setImporting(false); setSkill('listening'); setSectionIndex(0);
    setEditorVersion(value => value + 1);
    updateEdit({ content: draft, dirty: true });
    setNotice('Đã đưa nội dung vào trình soạn. Kiểm tra các trường và lưu bản nháp khi sẵn sàng.');
    window.scrollTo(0, 0);
  }

  async function loadExam(id: number) {
    resetMessages();
    setBusy('Đang mở đề…');
    try {
      const { exam } = await adminRequest<{ exam: ManagedExam }>(`admin-exams?id=${id}`);
      setSkill('listening'); setSectionIndex(0);
      updateEdit({ exam, content: readDraft(exam.content), dirty: false });
    } catch (failure) { setError(describeError(failure)); }
    finally { setBusy(''); }
  }

  async function save(change: ManagedExamChange) {
    resetMessages();
    setBusy('Đang lưu đề…');
    try {
      if (new TextEncoder().encode(JSON.stringify(change)).length > adminExamRequestLimit) throw new Error('Nội dung đề vượt giới hạn lưu. Hãy rút gọn phần văn bản dài nhất.');
      const { exam } = await postAdmin<{ exam: ManagedExam }>('admin-exams', change);
      updateEdit({ exam, content: readDraft(exam.content), dirty: false });
      setEditorVersion(value => value + 1);
      setList(current => [...(current ?? []).filter(item => item.id !== exam.id), exam].sort((a, b) => b.id - a.id));
      setNotice(change.action === 'save' ? 'Đã lưu bản nháp.' : `${statusNames[exam.status]} đề ${exam.id}.`);
      if (change.action !== 'save') onCatalogChange?.();
    } catch (failure) {
      setError(describeError(failure));
      setStale(failure instanceof AdminRequestError && failure.status === 409);
    }
    finally { setBusy(''); }
  }

  async function restoreJson(file: File) {
    if (!edit) return;
    resetMessages();
    setBusy('Đang đọc tệp…');
    try {
      if (file.size > adminExamRequestLimit) throw new Error('Tệp JSON vượt giới hạn 512 KB.');
      updateEdit({ ...edit, content: readDraft(JSON.parse(await file.text()) as unknown), dirty: true });
      setEditorVersion(value => value + 1);
      setNotice('Đã nạp tệp JSON. Kiểm tra nội dung rồi lưu bản nháp.');
    } catch (failure) { setError(failure instanceof SyntaxError ? 'Tệp không phải JSON hợp lệ.' : describeError(failure)); }
    finally { setBusy(''); }
  }

  async function upload(file: File) {
    if (!edit || skill !== 'listening') return;
    resetMessages();
    setBusy('Đang tải tệp nghe…');
    try {
      const mime = audioMime(file);
      if (!file.size || file.size > maxAudioBytes || !mime) throw new Error('Chọn tệp MP3, WAV, M4A hoặc OGG có dữ liệu, tối đa 3,5 MB.');
      const { url } = await adminRequest<{ url: string }>('exam-audio', { method: 'POST', headers: { 'Content-Type': mime }, body: file });
      const group = edit.content.listening[sectionIndex];
      updateEdit({ ...edit, dirty: true, content: { ...edit.content, listening: setAt(edit.content.listening, sectionIndex, { ...group, audio: url }) } });
      setNotice('Đã tải âm thanh. Lưu bản nháp để gắn tệp vào đề.');
    } catch (failure) { setError(describeError(failure)); }
    finally { setBusy(''); }
  }

  function changeContent(content: ExamDraft) {
    if (edit) updateEdit({ ...edit, content, dirty: true });
  }

  function saveDraft() {
    if (!edit) return;
    try {
      const content = readDraft(edit.content);
      if (content.listening.some(group => group.audio?.trim() && !validAudioUrl(group.audio.trim()))) throw new Error('Một đoạn nghe có đường dẫn chưa hợp lệ. Kiểm tra các liên kết HTTPS ở tab Nghe.');
      for (const group of content.listening) if (group.audio) group.audio = group.audio.trim();
      void save({ action: 'save', id: edit.exam?.id, revision: edit.exam?.revision, content });
    } catch (failure) { setError(describeError(failure)); }
  }

  const feedback = <>
    {busy && <p role="status" className="work-muted">{busy}</p>}
    {notice && <p role="status" className="work-message">{notice}</p>}
    {error && <p role="alert" className="work-error">{error}</p>}
  </>;

  if (importing) return <Suspense fallback={<p className="work-panel" role="status">Đang mở trình nhập tài liệu…</p>}>
    <ExamImportPanel onCancel={() => setImporting(false)} onApply={applyImported} />
  </Suspense>;

  if (!edit) return <section className="work-panel work-stack" aria-labelledby="admin-exam-list-title">
    <div className="admin-bar"><div><h2 id="admin-exam-list-title">Bộ đề do ban biên tập quản lý</h2><p className="work-muted">Mở một bộ đề để xem nội dung và trạng thái hiện tại.</p></div>
      <div className="work-actions"><button type="button" className="work-button work-secondary" onClick={() => setImporting(true)} disabled={Boolean(busy)}><FileInput size={18} aria-hidden="true" /> Nhập từ tài liệu</button><button type="button" className="work-button" onClick={openNew} disabled={Boolean(busy)}><FilePlus2 size={18} aria-hidden="true" /> Tạo đề mới</button></div></div>
    <label className="admin-field admin-narrow">Lọc trạng thái<select className="work-input" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
      <option value="all">Tất cả trạng thái</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {feedback}
    {loadingList ? <p role="status">Đang tải bộ đề…</p> : listError ? <div className="work-actions"><p className="work-error" role="alert">{listError}</p><button type="button" className="work-button work-secondary" onClick={() => { setLoadingList(true); setListError(''); setRequest(value => value + 1); }}>Thử lại</button></div>
      : !list?.some(row => filter === 'all' || row.status === filter) ? <p className="work-muted">Chưa có bộ đề trong danh sách này.</p>
        : <ul className="admin-exam-list">{list.filter(row => filter === 'all' || row.status === filter).map(exam => <li key={exam.id}>
          <span className="admin-list-icon"><FileText size={19} aria-hidden="true" /></span>
          <div><strong>{exam.title || 'Bộ đề chưa có tiêu đề'}</strong><p className="work-muted">Đề {exam.id}{exam.topic && ` · ${exam.topic}`}</p></div>
          <span className="admin-status" data-status={exam.status}>{statusNames[exam.status]}</span>
          <button type="button" className="work-button work-secondary" disabled={Boolean(busy)} onClick={() => void loadExam(exam.id)} aria-label={`Mở đề ${exam.id}`}>Mở đề</button>
        </li>)}</ul>}
  </section>;

  const content = edit.content;
  const locked = Boolean(edit.exam && edit.exam.status !== 'draft');
  const stage = edit.exam ? ({ draft: 'publish', published: 'archive', archived: 'restore' } as const)[edit.exam.status] : undefined;
  const StageIcon = stage ? stages[stage].icon : Plus;
  const open = skill === 'writing' || skill === 'speaking';
  const editorKey = `${skill}-${sectionIndex}-${editorVersion}`;

  return <section className="work-panel work-stack admin-exam-edit" aria-labelledby="admin-exam-editor-title">
    <button type="button" className="work-back" onClick={() => { if (edit.dirty) setDiscard(true); else { updateEdit(undefined); resetMessages(); } }} disabled={Boolean(busy)}><ArrowLeft size={18} aria-hidden="true" /> Danh sách bộ đề</button>
    {discard && <div className="work-confirm admin-fields"><p>Bạn có thay đổi chưa lưu. Bỏ thay đổi để quay về danh sách?</p><div className="work-actions"><button type="button" className="work-button work-secondary" onClick={() => setDiscard(false)}>Tiếp tục soạn</button><button type="button" className="work-button" onClick={() => { updateEdit(undefined); resetMessages(); }}>Bỏ thay đổi</button></div></div>}
    <div className="admin-bar"><div><h2 id="admin-exam-editor-title">{edit.exam ? `Đề ${edit.exam.id}` : 'Soạn đề mới'}</h2><p className="work-muted">{locked ? 'Nội dung đã công bố được giữ theo phiên bản. Bạn có thể tải JSON rồi tạo bản nháp mới.' : edit.dirty ? 'Có thay đổi chưa lưu lên hệ thống.' : 'Có thể lưu bản nháp trước khi điền đủ bốn kỹ năng.'}</p></div>
      <span className="admin-status" data-status={edit.exam?.status ?? 'draft'}>{statusNames[edit.exam?.status ?? 'draft']}</span></div>
    <div className="work-actions admin-editor-actions">
      {!locked && <button type="button" className="work-button" onClick={saveDraft} disabled={Boolean(busy) || Boolean(edit.exam && !edit.dirty)}><Save size={17} aria-hidden="true" /> Lưu bản nháp</button>}
      {canPublish && stage && <button type="button" className="work-button work-secondary" onClick={() => setConfirm(stage)} disabled={Boolean(busy) || edit.dirty} title={edit.dirty ? 'Lưu thay đổi trước' : undefined}><StageIcon size={17} aria-hidden="true" /> {stages[stage].label}</button>}
      <button type="button" className="work-button work-secondary" disabled={Boolean(busy)} onClick={() => downloadDraft(content, edit.exam ? `vstep-de-${edit.exam.id}.json` : 'vstep-mau-de.json')}><Download size={17} aria-hidden="true" /> Tải JSON</button>
      {!edit.exam && !edit.dirty && <button type="button" className="work-button work-secondary" onClick={() => setImporting(true)} disabled={Boolean(busy)}><FileInput size={18} aria-hidden="true" /> Nhập từ tài liệu</button>}
      {!locked && <label className="work-button work-secondary admin-file-button"><Upload size={17} aria-hidden="true" /> Nhập JSON<input type="file" accept=".json,application/json" disabled={Boolean(busy)} onChange={event => {
        const file = event.target.files?.[0];
        if (file) void restoreJson(file);
        event.target.value = '';
      }} /></label>}
    </div>
    {feedback}
    {stale && <p className="work-muted">Tải JSON để giữ phần đã soạn. Sau đó quay về danh sách và mở lại đề để lấy phiên bản mới.</p>}
    {confirm && edit.exam && <div className="work-confirm admin-fields"><p>{stages[confirm].note}</p><div className="work-actions"><button type="button" className="work-button work-secondary" onClick={() => setConfirm(undefined)}>Hủy</button><button type="button" className="work-button" onClick={() => { if (edit.exam) void save({ action: confirm, id: edit.exam.id, revision: edit.exam.revision }); }}>Xác nhận {stages[confirm].label.toLowerCase()}</button></div></div>}
    <fieldset className="admin-fieldset admin-fields" disabled={locked || Boolean(busy)}>
      <legend>Thông tin chung</legend>
      <Field label="Tên bộ đề" value={content.title} max={limits.title} onChange={title => changeContent({ ...content, title })} />
      <div className="admin-grid-2"><Field label="Chủ đề" value={content.topic} max={limits.topic} onChange={topic => changeContent({ ...content, topic })} /><Field label="Cấp độ" value={content.level} max={limits.level} onChange={level => changeContent({ ...content, level })} /></div>
    </fieldset>
    <div className="admin-sections">
      <div className="admin-tab-list" role="group" aria-label="Chọn kỹ năng để soạn">{tabs.map(([key, name, Icon]) => <button type="button" key={key} className="work-button work-secondary" aria-pressed={key === skill} disabled={Boolean(busy)} onClick={() => { setSkill(key); setSectionIndex(0); }}><Icon size={18} aria-hidden="true" /> {name}</button>)}</div>
      {skill === 'listening' && <p className="work-muted">Phần 1 có 8 đoạn, mỗi đoạn 1 câu. Phần 2 có 3 đoạn, mỗi đoạn 4 câu. Phần 3 có 3 đoạn, mỗi đoạn 5 câu.</p>}
      <label className="admin-field admin-narrow">{open ? 'Chọn phần' : 'Chọn đoạn'}
        <select className="work-input" value={sectionIndex} disabled={Boolean(busy)} onChange={event => setSectionIndex(Number(event.target.value))}>
          {content[skill].map((item, index) => <option key={index} value={index}>{skill === 'listening' ? `Phần ${index < 8 ? 1 : index < 11 ? 2 : 3} · Đoạn` : open ? 'Phần' : 'Đoạn'} {index + 1}{item.title && ` · ${item.title}`}</option>)}
        </select>
      </label>
      <fieldset className="admin-fieldset" aria-label="Nội dung kỹ năng" disabled={locked || Boolean(busy)}>
        {skill === 'writing' || skill === 'speaking'
          ? <TaskEditor key={editorKey} value={content[skill][sectionIndex]} skill={skill} index={sectionIndex} onChange={task => changeContent({ ...content, [skill]: setAt(content[skill], sectionIndex, task) })} />
          : <GroupEditor key={editorKey} value={content[skill][sectionIndex]} skill={skill} index={sectionIndex} onChange={group => changeContent({ ...content, [skill]: setAt(content[skill], sectionIndex, group) })} onAudio={file => void upload(file)} uploading={Boolean(busy)} />}
      </fieldset>
    </div>
  </section>;
}
