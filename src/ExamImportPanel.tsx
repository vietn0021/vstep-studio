import { ArrowDown, ArrowLeft, ArrowUp, Check, FileInput, FileText, ScanText, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import type { ExamDraft } from '../content/admin-exams';
import { adminRequest, describeError } from './admin-client';
import { readDraft } from './admin-draft';
import { examFileAccept, extractExamFile } from './import-exam-files';
import { parseExamText, splitExamText } from './import-exam-parser';
import './exam-import-panel.css';

type Candidate = ReturnType<typeof splitExamText>[number];
type DocumentSource = { key: number; file: File; pageRange: string };
type Review = ReturnType<typeof parseExamText>;
type Mode = 'exam' | 'answer';
type Props = { onCancel: () => void; onApply: (draft: ExamDraft) => void };

const formatFileTypes = 'PDF, DOCX, TXT, Markdown, JPG, PNG hoặc WebP';
const sourceNames = { exam: 'nội dung đề', answer: 'đáp án' };
const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

function FileSources({ mode, files, onChange, onExtract, setKey, locked }: { mode: Mode; files: DocumentSource[]; onChange: (files: DocumentSource[]) => void; onExtract: () => void; setKey: () => number; locked: boolean }) {
  const hintId = useId();
  function add(event: ChangeEvent<HTMLInputElement>) {
    const additions = Array.from(event.target.files ?? [], file => ({ key: setKey(), file, pageRange: '' }));
    onChange([...files, ...additions]);
    event.target.value = '';
  }

  function swap(index: number, offset: number) {
    const next = [...files];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }

  return <div className="admin-fields exam-import-source">
    <label className="admin-field">Chọn tệp {sourceNames[mode]}
      <input className="work-input" type="file" multiple accept={examFileAccept} onChange={add} disabled={locked} aria-describedby={hintId} />
    </label>
    <p className="work-muted" id={hintId}>{formatFileTypes}. Thứ tự bên dưới là thứ tự đọc. Với PDF, chọn tối đa 24 trang mỗi tệp.</p>
    {files.length > 0 && <>
      <ol className="exam-import-files">{files.map(({ file, key, pageRange }, index) => <li key={key}>
        <div className="exam-import-file-heading"><span><FileText size={17} aria-hidden="true" /> <strong>{file.name}</strong></span>
          <div className="work-actions">
            <button type="button" className="work-button work-secondary exam-import-icon" aria-label={`Đưa ${file.name} lên trước`} disabled={locked || index === 0} onClick={() => swap(index, -1)}><ArrowUp size={17} aria-hidden="true" /></button>
            <button type="button" className="work-button work-secondary exam-import-icon" aria-label={`Đưa ${file.name} xuống sau`} disabled={locked || index === files.length - 1} onClick={() => swap(index, 1)}><ArrowDown size={17} aria-hidden="true" /></button>
            <button type="button" className="work-button work-secondary exam-import-icon" aria-label={`Bỏ ${file.name}`} disabled={locked} onClick={() => onChange(files.filter(item => item.key !== key))}><Trash2 size={17} aria-hidden="true" /></button>
          </div>
        </div>
        {isPdf(file) && <label className="admin-field exam-import-range">Trang PDF của {file.name}
          <input className="work-input" type="text" placeholder="Ví dụ 21–26, 30" value={pageRange} maxLength={120} disabled={locked} onChange={event => onChange(files.map(item => item.key === key ? { ...item, pageRange: event.target.value } : item))} />
        </label>}
      </li>)}</ol>
      <button type="button" className="work-button work-secondary exam-import-action" onClick={onExtract} disabled={locked}><ScanText size={17} aria-hidden="true" /> Đọc tệp {sourceNames[mode]}</button>
    </>}
  </div>;
}

function CandidatePicker({ candidates, label, value, onChange, answer, combined }: { candidates: Candidate[]; label: string; value: string; onChange: (value: string) => void; answer?: boolean; combined?: Candidate }) {
  const selected = value === 'combined' ? combined : value && value !== 'none' ? candidates[Number(value)] : undefined;
  return <div className="admin-fields">
    <label className="admin-field">{label}
      <select className="work-input" value={value} onChange={event => onChange(event.target.value)}>
        {candidates.length > 1 && <option value="">Chọn đúng mục</option>}
        {answer && <option value="none">Dùng đáp án trong cùng tài liệu</option>}
        {candidates.map((candidate, index) => <option key={index} value={String(index)}>{candidate.label}</option>)}
        {combined && <option value="combined">Ghép văn bản đã chọn thành một đề</option>}
      </select>
    </label>
    {value === 'combined' && <p className="work-confirm" role="status">Chỉ ghép khi tất cả phần và trang đã chọn thuộc cùng một đề thi.</p>}
    {selected && <details className="exam-import-text-preview" open={candidates.length > 1 || undefined}>
      <summary>Xem văn bản của mục đã chọn</summary>
      <pre>{selected.text.slice(0, 2400)}{selected.text.length > 2400 && '\n…'}</pre>
    </details>}
  </div>;
}

function Warnings({ values, heading }: { values: string[]; heading: string }) {
  if (!values.length) return null;
  const unique = [...new Set(values)];
  return <div className="work-confirm exam-import-warning">
    <h3>{heading}</h3><ul>{unique.slice(0, 10).map(item => <li key={item}>{item}</li>)}</ul>
    {unique.length > 10 && <details><summary>Xem {unique.length - 10} lưu ý khác</summary><ul>{unique.slice(10).map(item => <li key={item}>{item}</li>)}</ul></details>}
  </div>;
}

function ReviewDraft({ draft, warnings, onApply, onBack }: Review & { onApply: (draft: ExamDraft) => void; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const listening = draft.listening.flatMap(group => group.questions).filter(item => item.prompt.trim());
  const reading = draft.reading.flatMap(group => group.questions).filter(item => item.prompt.trim());
  const writing = draft.writing.filter(task => task.prompt.trim());
  const speaking = draft.speaking.filter(task => task.prompt.trim());
  const missingAnswers = [...listening, ...reading].filter(question => question.answer < 0).length;
  const listeningAudio = draft.listening.filter(group => group.audio?.trim()).length;
  const hasContent = Boolean(listening.length || reading.length || writing.length || speaking.length);
  const counts = [
    ['Nghe', `${listening.length}/35 câu`, `${listeningAudio}/14 tệp âm thanh`], ['Đọc', `${reading.length}/40 câu`],
    ['Viết', `${writing.length}/2 bài`], ['Nói', `${speaking.length}/3 phần`],
  ];
  const samples = [listening[0]?.prompt, reading[0]?.prompt, writing[0]?.prompt, speaking[0]?.prompt];
  const issues = [
    ...warnings,
    ...(missingAnswers ? [`Còn ${missingAnswers} câu đã nhận dạng nhưng chưa có đáp án.`] : []),
    ...(listeningAudio < 14 ? ['Kiểm tra và bổ sung âm thanh cho các đoạn nghe trong trình soạn đề.'] : []),
    ...(!hasContent ? ['Chưa nhận dạng được câu hỏi hay đề bài. Kiểm tra lại văn bản hoặc khoảng trang đã chọn.'] : []),
  ];

  return <section className="exam-import-step admin-fields" aria-labelledby="import-review-title">
    <div><h3 ref={heading} tabIndex={-1} id="import-review-title">Kiểm tra bản nháp trước khi áp dụng</h3><p className="work-muted">{draft.title || 'Chưa có tên đề'}{draft.topic && ` · ${draft.topic}`}</p></div>
    <dl className="exam-import-counts">{counts.map(([name, count, extra]) => <div key={name}><dt>{name}</dt><dd>{count}</dd>{extra && <dd className="work-muted">{extra}</dd>}</div>)}</dl>
    {hasContent && <details className="exam-import-text-preview"><summary>Xem mẫu nội dung đã nhận dạng</summary><dl>{counts.map(([name], index) => samples[index] && <div key={name}><dt>{name}</dt><dd>{samples[index]}</dd></div>)}</dl></details>}
    <Warnings values={issues} heading="Các mục cần rà soát" />
    <p className="work-muted">Sau khi áp dụng, bạn có thể sửa từng phần trong trình soạn. Hãy đối chiếu đáp án và nội dung với tài liệu gốc trước khi lưu hoặc công bố.</p>
    <div className="work-actions"><button type="button" className="work-button work-secondary" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" /> Đổi nội dung</button><button type="button" className="work-button" disabled={!hasContent} onClick={() => onApply(draft)}><Check size={18} aria-hidden="true" /> Áp dụng vào bản nháp mới</button></div>
  </section>;
}

export default function ExamImportPanel({ onCancel, onApply }: Props) {
  const [files, setFiles] = useState<Record<Mode, DocumentSource[]>>({ exam: [], answer: [] });
  const [text, setText] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [extractionWarnings, setExtractionWarnings] = useState<Record<Mode, string[]>>({ exam: [], answer: [] });
  const [extracted, setExtracted] = useState('');
  const [candidateSet, setCandidateSet] = useState<{ exam: Candidate[]; answer: Candidate[] }>();
  const [exam, setExam] = useState('');
  const [answer, setAnswer] = useState('none');
  const [title, setTitle] = useState('');
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [useCloud, setUseCloud] = useState(false);
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const job = useRef<AbortController | undefined>(undefined);
  const counter = useRef(0);
  const locked = Boolean(progress);
  const pendingFiles = files.exam.length + files.answer.length;
  const combinedExam = candidateSet && candidateSet.exam.length > 1 ? { label: candidateSet.exam[0].label, text } : undefined;

  useEffect(() => {
    const request = new AbortController();
    adminRequest<{ available: boolean }>('exam-import', { signal: request.signal }).then(response => setCloudAvailable(response.available === true)).catch(() => {});
    return () => { request.abort(); job.current?.abort(); };
  }, []);

  function clearPreview() { setCandidateSet(undefined); setReview(undefined); }

  async function extract(mode: Mode) {
    if (job.current || !files[mode].length) return;
    const controller = new AbortController();
    job.current = controller;
    setError(''); setExtracted(''); setProgress('Đang chuẩn bị đọc tài liệu…');
    const warnings: string[] = [];
    const pieces: string[] = [];
    const readKeys = new Set<number>();
    for (const [index, { key, file, pageRange }] of files[mode].entries()) {
      if (controller.signal.aborted) break;
      const prefix = `Tệp ${index + 1}/${files[mode].length}`;
      setProgress(`${prefix} · Đang đọc ${file.name}…`);
      try {
        const result = await extractExamFile(file, {
          pageRange: pageRange.trim() || undefined, signal: controller.signal,
          onProgress: message => { if (!controller.signal.aborted) setProgress(`${prefix} · ${message}`); },
        });
        if (result.text.trim()) { pieces.push(result.text.trim()); readKeys.add(key); }
        else warnings.push(`${file.name}: không trích xuất được văn bản.`);
        warnings.push(...result.warnings.map(warning => `${file.name}: ${warning}`));
      } catch (failure) {
        if (!controller.signal.aborted) warnings.push(`${file.name}: ${describeError(failure)}`);
      }
    }

    if (!controller.signal.aborted) {
      setExtractionWarnings(current => ({ ...current, [mode]: warnings }));
      if (pieces.length) {
        const setSource = mode === 'exam' ? setText : setAnswerText;
        setSource(previous => [previous.trim(), ...pieces].filter(Boolean).join('\n\n'));
        setFiles(current => ({ ...current, [mode]: current[mode].filter(file => !readKeys.has(file.key)) }));
        clearPreview();
        setExtracted(`Đã thêm văn bản ${sourceNames[mode]} từ ${pieces.length} tệp. Kiểm tra và sửa lỗi nhận dạng ngay trong ô văn bản.`);
      } else setError('Chưa đọc được văn bản. Kiểm tra tệp, khoảng trang hoặc dán văn bản trực tiếp.');
    } else setExtracted('Đã dừng đọc tệp. Văn bản hiện có được giữ lại.');
    if (job.current === controller) { job.current = undefined; setProgress(''); }
  }

  function separate() {
    if (!text.trim()) { setError('Hãy đọc tệp hoặc dán văn bản đề trước.'); return; }
    setError(''); setReview(undefined);
    try {
      const sources = splitExamText(text);
      const answers = answerText.trim() ? splitExamText(answerText) : [];
      if (!sources.length) throw new Error('Chưa nhận ra nội dung đề. Kiểm tra lại văn bản.');
      setCandidateSet({ exam: sources, answer: answers });
      setExam(sources.length === 1 ? '0' : '');
      setAnswer(answers.length === 1 ? '0' : answers.length ? '' : 'none');
    } catch (failure) { setError(describeError(failure)); }
  }

  async function prepareReview() {
    if (!candidateSet || !exam || !answer || job.current) return;
    const selectedExam = exam === 'combined' ? combinedExam : candidateSet.exam[Number(exam)];
    const selectedAnswer = answer === 'none' ? undefined : candidateSet.answer[Number(answer)]?.text;
    if (!selectedExam) return;
    const fallbackTitle = (title.trim() || selectedExam.label).slice(0, 180);
    const controller = new AbortController();
    job.current = controller;
    setError(''); setReview(undefined);
    setProgress(useCloud ? 'Đang phân tích văn bản bằng AI nâng cao…' : 'Đang nhận dạng nội dung bốn kỹ năng…');
    try {
      const analysis = useCloud && cloudAvailable
        ? await adminRequest<Review>('exam-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ text: selectedExam.text, answerText: selectedAnswer, title: fallbackTitle }) })
        : parseExamText(selectedExam.text, selectedAnswer, fallbackTitle);
      if (!controller.signal.aborted) setReview({ draft: readDraft(analysis.draft), warnings: analysis.warnings });
    } catch (failure) {
      if (!controller.signal.aborted) setError(describeError(failure));
    } finally {
      if (job.current === controller) { job.current = undefined; setProgress(''); }
    }
  }

  return <section className="work-panel work-stack exam-import" aria-labelledby="exam-import-title">
    <button type="button" className="work-back" onClick={() => pendingFiles || text.trim() || answerText.trim() ? setConfirmExit(true) : onCancel()} disabled={locked}><ArrowLeft size={18} aria-hidden="true" /> Quay lại</button>
    {confirmExit && <div className="work-confirm admin-fields"><p>Bỏ tệp và văn bản chưa áp dụng để quay lại?</p><div className="work-actions"><button type="button" className="work-button work-secondary" onClick={() => setConfirmExit(false)}>Tiếp tục nhập</button><button type="button" className="work-button" onClick={onCancel}>Bỏ nội dung nhập</button></div></div>}
    <div className="work-heading"><span className="work-heading-icon"><FileInput size={22} aria-hidden="true" /></span><div><h2 id="exam-import-title">Nhập từ tài liệu</h2><p>Trích văn bản từ tệp hoặc dán nội dung. Mỗi lần nhập tạo một bản nháp cho một bộ đề.</p></div></div>
    {locked && <div className="work-actions exam-import-progress"><p role="status">{progress}</p><button type="button" className="work-button work-secondary" onClick={() => job.current?.abort()}>Dừng xử lý</button></div>}
    {review ? <ReviewDraft {...review} onApply={onApply} onBack={() => setReview(undefined)} /> : <>
      <fieldset className="exam-import-step admin-fields" disabled={locked}>
        <legend>Nguồn nội dung đề</legend>
        <FileSources mode="exam" files={files.exam} onChange={next => { setFiles(current => ({ ...current, exam: next })); clearPreview(); }} onExtract={() => void extract('exam')} setKey={() => ++counter.current} locked={locked} />
        <label className="admin-field">Văn bản đề<textarea className="work-input admin-textarea" rows={8} value={text} placeholder="Dán văn bản đề hoặc đọc tệp ở trên rồi chỉnh sửa tại đây." onChange={event => { setText(event.target.value); clearPreview(); }} /></label>
        <Warnings values={extractionWarnings.exam} heading="Lưu ý khi đọc đề" />
      </fieldset>
      <details className="exam-import-answer exam-import-step" open={answerText ? true : undefined}>
        <summary>Đáp án từ tài liệu riêng (không bắt buộc)</summary>
        <fieldset className="admin-fields admin-fieldset" disabled={locked}>
          <FileSources mode="answer" files={files.answer} onChange={next => { setFiles(current => ({ ...current, answer: next })); clearPreview(); }} onExtract={() => void extract('answer')} setKey={() => ++counter.current} locked={locked} />
          <label className="admin-field">Văn bản đáp án<textarea className="work-input admin-textarea" rows={5} value={answerText} placeholder="Ví dụ: Listening: 1 A, 2 B, 3 C…" onChange={event => { setAnswerText(event.target.value); clearPreview(); }} /></label>
          <Warnings values={extractionWarnings.answer} heading="Lưu ý khi đọc đáp án" />
        </fieldset>
      </details>
      {extracted && <p className="work-message" role="status">{extracted}</p>}
      {error && <p className="work-error" role="alert">{error}</p>}
      {!candidateSet && <div className="admin-fields">{pendingFiles > 0 && !locked && <p className="work-muted">Đọc các tệp đã chọn hoặc bỏ chúng khỏi danh sách trước khi tách đề.</p>}<button type="button" className="work-button exam-import-action" onClick={separate} disabled={locked || Boolean(pendingFiles) || !text.trim()}>Tách đề để xem trước</button></div>}
      {candidateSet && <fieldset className="exam-import-step admin-fields" disabled={locked}>
        <legend>Chọn đề và kiểm tra phần ghép</legend>
        <CandidatePicker label={`Bộ đề tìm được (${candidateSet.exam.length})`} candidates={candidateSet.exam} value={exam} combined={combinedExam} onChange={value => { setExam(value); setError(''); }} />
        {!!candidateSet.answer.length && <CandidatePicker label="Bộ đáp án tương ứng" candidates={candidateSet.answer} value={answer} onChange={value => { setAnswer(value); setError(''); }} answer />}
        <label className="admin-field admin-narrow">Tên gợi ý (không bắt buộc)<input className="work-input" value={title} maxLength={180} onChange={event => setTitle(event.target.value)} /></label>
        {cloudAvailable && <div className="exam-import-cloud"><label><input type="checkbox" checked={useCloud} onChange={event => setUseCloud(event.target.checked)} /><Sparkles size={18} aria-hidden="true" /> Dùng AI nâng cao</label><p className="work-muted">Chỉ gửi văn bản đã trích của đề và đáp án bạn chọn đến AI Gateway. Lượt xử lý có thể tính vào hạn mức AI của trang.</p></div>}
        <button type="button" className="work-button exam-import-action" disabled={!exam || !answer} onClick={() => void prepareReview()}>{useCloud ? 'Phân tích với AI nâng cao' : 'Nhận dạng và xem bản nháp'}</button>
      </fieldset>}
    </>}
  </section>;
}
