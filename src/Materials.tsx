import { BookOpen, Download, ExternalLink, FileText, FolderOpen, Headphones, Link2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { skills, type Skill } from '../content/types';
import { skillNames } from './study';

const sourcePage = 'https://vstep.ftu.edu.vn/ky-thi-vstep/gioi-thieu-vstep/de-thi-minh-hoa-thi-danh-gia-nlta-vstep/';
const sourcePdf = 'https://vstep.ftu.edu.vn/wp-content/uploads/2023/10/DE-THI-MINH-HOA-VSTEP.pdf';
const maximumDownloadBytes = 30 * 1024 * 1024;
const maximumLocalBytes = 150 * 1024 * 1024;
const mimeTypes: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', aac: 'audio/aac', webm: 'audio/webm', mp4: 'video/mp4',
  pdf: 'application/pdf', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
type Material = { id: string; name: string; skill: Skill; blob?: Blob; source?: string };
const getMime = (name: string) => mimeTypes[(name.split('.').pop() ?? '').toLowerCase()];

async function withMaterials<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('vstep-study', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('materials', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction('materials', mode);
      const request = action(transaction.objectStore('materials'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
      transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

async function downloadFile(url: URL, mime: string) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000) });
  if (!response.ok || !response.body) throw new Error('Không tải được tệp từ nguồn này.');
  if (Number(response.headers.get('content-length')) > maximumDownloadBytes) throw new Error('Tệp vượt quá 30 MB.');
  const type = response.headers.get('content-type')?.split(';')[0].toLowerCase();
  if (type === 'text/html' || type === 'image/svg+xml') throw new Error('Đường dẫn cần trỏ trực tiếp đến tệp.');
  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maximumDownloadBytes) {
      await reader.cancel();
      throw new Error('Tệp vượt quá 30 MB.');
    }
    const chunk = new Uint8Array(value.byteLength);
    chunk.set(value);
    chunks.push(chunk.buffer);
  }
  if (!size) throw new Error('Tệp trống.');
  return new Blob(chunks, { type: mime });
}

function MaterialRow({ material, remove }: { material: Material; remove: () => void }) {
  const [objectUrl, setObjectUrl] = useState('');
  const { name, skill, blob, source } = material;
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const Icon = blob?.type.startsWith('audio/') ? Headphones : FileText;
  return <article className="work-material-row">
    <div className="work-heading-icon"><Icon size={20} /></div>
    <div className="work-material-info"><h3>{name}</h3><p>{skillNames[skill]} · {blob ? `${Math.max(1, Math.round(blob.size / 1024))} KB` : 'Liên kết tệp'}</p>
      {blob?.type.startsWith('audio/') && objectUrl && <audio controls src={objectUrl} preload="none" aria-label={`Nghe ${name}`} />}
    </div>
    <div className="work-actions">
      {objectUrl && <a href={objectUrl} download={name} className="work-button work-secondary"><Download size={16} /> Tải xuống</a>}
      {objectUrl && blob?.type === 'application/pdf' && <a href={objectUrl} target="_blank" rel="noreferrer" className="work-button work-secondary"><ExternalLink size={16} /> Mở PDF</a>}
      {source && <a href={source} target="_blank" rel="noreferrer" className="work-button work-secondary"><ExternalLink size={16} /> Nguồn</a>}
      <button type="button" className="work-icon-button" aria-label={`Xóa ${name}`} onClick={remove}><Trash2 size={18} /></button>
    </div>
  </article>;
}

export default function Materials() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [skill, setSkill] = useState<Skill>('listening');
  const [filter, setFilter] = useState<Skill | 'all'>('all');
  const [source, setSource] = useState('');
  const [mode, setMode] = useState<'file' | 'url'>('file');
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    withMaterials<Material[]>('readonly', (store) => store.getAll()).then(setMaterials).catch(() => setError('Kho tệp chưa truy cập được trên trình duyệt này.'));
  }, []);

  async function save(material: Material) {
    await withMaterials('readwrite', (store) => store.add(material));
    setMaterials((current) => [material, ...current]);
    setFilter('all');
  }

  async function importMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('file');
    setBusy(true);
    setError('');
    setAnnouncement('');
    try {
      const base = { id: crypto.randomUUID(), skill };
      if (mode === 'file') {
        if (!(file instanceof File) || !file.size) throw new Error('Hãy chọn một tệp có nội dung.');
        const mime = getMime(file.name);
        if (!mime) throw new Error('Hỗ trợ MP3, WAV, M4A, OGG, AAC, WEBM, MP4, PDF, DOCX và TXT.');
        if (file.size > maximumLocalBytes) throw new Error('Tệp vượt quá 150 MB.');
        await save({ ...base, name: file.name, blob: file.slice(0, file.size, mime) });
        form.reset();
        setAnnouncement('Đã thêm tệp vào kho tài liệu.');
      } else {
        const url = new URL(source.trim());
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Nhập địa chỉ HTTPS công khai của tệp.');
        const name = decodeURIComponent(url.pathname.split('/').pop() || url.hostname);
        const mime = getMime(name);
        if (!mime) {
          await save({ ...base, name, source: url.href });
          setAnnouncement('Đã lưu liên kết. Mở nguồn để tải tệp, sau đó thêm tệp từ thiết bị.');
        } else {
          const blob = await downloadFile(url, mime).catch(() => undefined);
          await save({ ...base, name, source: url.href, blob });
          setAnnouncement(blob ? 'Đã tải và thêm tệp.' : 'Đã lưu liên kết. Nếu nguồn hạn chế tải trực tiếp hoặc tệp vượt 30 MB, bạn vẫn có thể mở nguồn.');
        }
        setSource('');
      }
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : 'Không thể lưu tài liệu. Hãy kiểm tra dung lượng và quyền lưu trữ.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await withMaterials('readwrite', (store) => store.delete(id));
      setMaterials((current) => current.filter((entry) => entry.id !== id));
      setAnnouncement('Đã xóa tài liệu.');
    } catch {
      setError('Không xóa được tài liệu. Vui lòng thử lại.');
    }
  }

  const visible = materials.filter((material) => filter === 'all' || material.skill === filter);
  return <section className="work-stack" aria-labelledby="materials-title">
    <header className="work-heading"><div className="work-heading-icon"><FolderOpen size={24} /></div><div><h1 id="materials-title">Kho tài liệu</h1><p>Thêm tệp riêng theo kỹ năng và tải lại khi cần. Tệp lưu trong trình duyệt này.</p></div></header>
    <section className="work-panel work-source">
      <div className="work-heading-icon"><FileText size={22} /></div><div><h2>Đề minh họa VSTEP 3–5</h2><p>Trường Đại học Ngoại thương · PDF · 4 kỹ năng</p></div>
      <div className="work-actions"><a className="work-button work-secondary" href={sourcePage} target="_blank" rel="noreferrer">Trang nguồn</a><a className="work-button" href={sourcePdf} target="_blank" rel="noreferrer"><Download size={17} /> Mở PDF để tải</a></div>
    </section>
    <details className="work-panel work-cues work-sample-index">
      <summary><BookOpen size={17} /> Mục lục tệp Tổng hợp đề thi VSTEP B1 B2 C1</summary>
      <p className="work-muted">Số trang tính theo trình đọc PDF. Dùng mục Thêm tài liệu để lưu bản tệp từ máy.</p>
      <dl><div><dt>Nghe</dt><dd>Đề mẫu 3–8 · Bài luyện 235–298</dd></div><div><dt>Đọc</dt><dd>Đề mẫu 9–17 · Bài luyện 20–107</dd></div><div><dt>Viết</dt><dd>Đề mẫu 18 · Bài luyện 108–122</dd></div><div><dt>Nói</dt><dd>Đề mẫu 19 · Bài luyện 123–234 · Cụm từ 299–300</dd></div></dl>
    </details>
    <form className="work-panel work-import" onSubmit={importMaterial}>
      <h2><Plus size={22} /> Thêm tài liệu</h2>
      <div className="work-actions"><button type="button" className={`work-button ${mode === 'file' ? '' : 'work-secondary'}`} aria-pressed={mode === 'file'} onClick={() => setMode('file')} disabled={busy}><FolderOpen size={17} /> Tệp từ thiết bị</button><button type="button" className={`work-button ${mode === 'url' ? '' : 'work-secondary'}`} aria-pressed={mode === 'url'} onClick={() => setMode('url')} disabled={busy}><Link2 size={17} /> Đường dẫn tệp</button></div>
      <div className="work-import-fields">
        <label>Kỹ năng<select className="work-input" value={skill} onChange={(event) => setSkill(event.target.value as Skill)}>{skills.map((key) => <option value={key} key={key}>{skillNames[key]}</option>)}</select></label>
        {mode === 'file' ? <label>Chọn tệp<input className="work-input" type="file" name="file" accept=".mp3,.wav,.m4a,.ogg,.aac,.webm,.mp4,.pdf,.docx,.txt" required /></label> : <label>Địa chỉ HTTPS<input className="work-input" type="url" name="source" placeholder="https://…/tai-lieu.pdf" value={source} onChange={(event) => setSource(event.target.value)} required /></label>}
        <button type="submit" className="work-button" disabled={busy}><Plus size={18} /> {busy ? 'Đang thêm…' : 'Thêm vào kho'}</button>
      </div>
      <p className="work-muted">Tệp từ thiết bị tối đa 150 MB. Tải trực tiếp từ đường dẫn tối đa 30 MB. Hỗ trợ âm thanh, MP4, PDF, DOCX và TXT.</p>
      {announcement && <p className="work-message" role="status">{announcement}</p>}
      {error && <p className="work-error" role="alert">{error}</p>}
    </form>
    <section className="work-panel work-library" aria-label="Tài liệu đã thêm">
      <div className="work-review-head"><h2>Tài liệu của bạn</h2><select className="work-input" aria-label="Lọc tài liệu theo kỹ năng" value={filter} onChange={(event) => setFilter(event.target.value as Skill | 'all')}><option value="all">Tất cả kỹ năng</option>{skills.map((key) => <option value={key} key={key}>{skillNames[key]}</option>)}</select></div>
      {visible.length ? visible.map((material) => <MaterialRow key={material.id} material={material} remove={() => void remove(material.id)} />) : <p className="work-muted">Chưa có tài liệu trong danh sách này.</p>}
    </section>
  </section>;
}
