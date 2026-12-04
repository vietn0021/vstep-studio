import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  AudioLines, BookOpen, ChevronRight, Clock3, FileText, FolderOpen, GraduationCap,
  Headphones, History, LayoutGrid, Mic, PencilLine, Route, Search, Shield, Shuffle, Target, UserRound,
} from 'lucide-react';
import type { StudyMode } from '../content/types';
import TargetPicker, { type TargetProps } from './TargetPicker';
import './dashboard.css';

export type View = 'home' | 'exams' | 'plan' | 'theory' | 'materials' | 'history' | 'practice' | 'account' | 'full-exam' | 'admin';
export type DashboardSkill = 'listening' | 'reading' | 'writing' | 'speaking';

export interface DashboardProps extends TargetProps {
  view: View;
  onNavigate: (view: View) => void;
  examCatalog: { id: number; title: string; topic: string; level: string }[];
  onStart: (examId: number, skill: DashboardSkill, mode?: StudyMode) => void;
  onRotate: (examIds: number[], skill: DashboardSkill, mode?: StudyMode) => void;
  onStartFull?: (examId: number) => void;
  onRotateFull: (examIds: number[]) => void;
  onResumeFull?: () => void;
  onAccount: (mode: 'login' | 'register') => void;
  username?: string;
  canManage?: boolean;
  activeMode?: StudyMode;
  history: { examId: number; skill: DashboardSkill; score: number; date: string }[];
  children?: ReactNode;
}

const navigation = [
  { view: 'home', label: 'Tổng quan', short: 'Trang chủ', icon: LayoutGrid },
  { view: 'exams', label: 'Ngân hàng đề', short: 'Bộ đề', icon: FileText },
  { view: 'plan', label: 'Lộ trình ôn', short: 'Lộ trình', icon: Route },
  { view: 'theory', label: 'Ôn lý thuyết', short: 'Lý thuyết', icon: BookOpen },
  { view: 'materials', label: 'Tài liệu', short: 'Tài liệu', icon: FolderOpen },
  { view: 'history', label: 'Lịch sử luyện tập', short: 'Lịch sử', icon: History },
] as const;

const skills = [
  { id: 'listening', name: 'Nghe', english: 'Listening', icon: Headphones, duration: '40 phút', volume: '35 câu', description: 'Nghe thông báo, hội thoại và bài nói.' },
  { id: 'reading', name: 'Đọc', english: 'Reading', icon: BookOpen, duration: '60 phút', volume: '40 câu', description: 'Tìm ý chính, chi tiết và hàm ý trong bài.' },
  { id: 'writing', name: 'Viết', english: 'Writing', icon: PencilLine, duration: '60 phút', volume: '2 bài', description: 'Viết thư và triển khai bài luận.' },
  { id: 'speaking', name: 'Nói', english: 'Speaking', icon: Mic, duration: '12 phút', volume: '3 phần', description: 'Trả lời, thảo luận và phát triển chủ đề.' },
] as const;

const lessons: Record<DashboardSkill, {
  title: string;
  summary: string;
  steps: { title: string; text: string }[];
  example: string;
  fix: string;
}> = {
  listening: {
    title: 'Nghe có mục đích',
    summary: 'Các đoạn ngắn, hội thoại và bài nói dài kiểm tra khả năng nắm chi tiết, ý chính, mục đích và hàm ý của người nói.',
    steps: [
      { title: 'Đọc câu hỏi trước', text: 'Xác định câu hỏi đang cần thời gian, địa điểm, lý do hay quan điểm. Với câu hỏi về giờ giấc, hãy lướt qua các mốc giờ trong đáp án trước khi nghe.' },
      { title: 'Theo dõi sự thay đổi ý', text: 'Đánh dấu các tín hiệu như actually, instead, however và in the end. Chúng thường báo hiệu điều chỉnh kế hoạch, ngoại lệ hoặc kết luận cuối cùng.' },
      { title: 'Tách người nói và ý kiến', text: 'Trong hội thoại, ghi nhanh ai nêu ý kiến nào. Với câu hỏi suy luận, tìm bằng chứng từ lời nói hoặc tình huống trước khi chọn.' },
    ],
    example: '“We planned to leave at nine, but the coach now leaves at half past nine.” Giờ khởi hành mới là 9:30. 9:00 chỉ là kế hoạch cũ.',
    fix: 'Nếu nhầm chi tiết, nghe lại đúng câu chứa đáp án, ghi từ báo hiệu thay đổi rồi nghe một lượt ở tốc độ gốc. Nếu sai ý chính, tóm tắt mỗi đoạn bằng một câu tiếng Anh trước khi xem lựa chọn.',
  },
  reading: {
    title: 'Đọc theo câu hỏi',
    summary: 'Phần Đọc gồm bốn văn bản. Câu hỏi thường yêu cầu nhận ra ý chính, dữ kiện, thái độ, hàm ý và nghĩa từ trong ngữ cảnh.',
    steps: [
      { title: 'Lướt để thấy cấu trúc', text: 'Đọc tiêu đề, câu mở đoạn và đoạn kết. Viết vài từ cho vai trò từng đoạn, chẳng hạn “nêu vấn đề”, “đưa ví dụ” hoặc “đề xuất giải pháp”.' },
      { title: 'Tìm bằng chứng', text: 'Với câu chi tiết, khoanh từ khóa rồi dò cả cách diễn đạt tương đương. Đọc câu chứa thông tin và câu liền kề để tránh lấy dữ kiện rời khỏi ngữ cảnh.' },
      { title: 'Kiểm tra giới hạn của suy luận', text: 'Gạch các từ cực đoan như all, never, completely trong đáp án. Chọn kết luận có thể rút ra từ bài, kể cả khi kinh nghiệm cá nhân cho bạn một đáp án khác.' },
    ],
    example: '“The first workshop filled up within a day, so the library added a second session.” Có thể suy ra nhu cầu ban đầu cao. Câu này chưa cho biết buổi thứ hai có kín chỗ hay không.',
    fix: 'Với mỗi câu sai, chép một câu làm bằng chứng và viết lại bằng từ của bạn. Nếu sai câu nghĩa từ, che từ cần đoán và thử điền một từ phù hợp với câu.',
  },
  writing: {
    title: 'Lập dàn ý trước khi viết',
    summary: 'Hai nhiệm vụ gồm một thư hoặc email khoảng 120 từ và một bài luận khoảng 250 từ. Bài luận có trọng số gấp đôi bài thư.',
    steps: [
      { title: 'Thư hoặc email', text: 'Xác định người nhận và mục đích. Gạch từng ý mà đề yêu cầu, sau đó chia chúng thành các đoạn ngắn. Mở thư nêu lý do viết, cuối thư nhắc lại yêu cầu hoặc lời cảm ơn phù hợp.' },
      { title: 'Bài luận', text: 'Viết một câu trả lời trực tiếp cho câu hỏi đề bài. Mỗi đoạn thân bài phát triển một lý do bằng giải thích và một ví dụ liên quan. Kết bài chốt lại lập trường.' },
      { title: 'Rà soát chủ động', text: 'Dành vài phút cuối kiểm tra xem bạn đã trả lời đủ ý chưa. Đọc riêng động từ chính và chủ ngữ để phát hiện lỗi thì, hòa hợp và câu thiếu thành phần.' },
    ],
    example: '“I am writing to ask whether the course fee includes materials.” Với bài luận, phát triển một ý bằng câu chủ đề → giải thích → ví dụ về một người hay tình huống cụ thể.',
    fix: 'Chọn hai lỗi lặp lại nhiều nhất, chẳng hạn thiếu mạo từ hoặc câu quá dài. Viết lại các câu mắc lỗi, rồi đọc cả đoạn để kiểm tra cách chúng nối với nhau.',
  },
  speaking: {
    title: 'Trả lời rồi phát triển ý',
    summary: 'Ba phần lần lượt là tương tác xã hội, chọn và bảo vệ một giải pháp, sau cùng là phát triển một chủ đề và trả lời câu hỏi mở rộng.',
    steps: [
      { title: 'Phần 1 · Tương tác xã hội', text: 'Trả lời trực tiếp, thêm một chi tiết hoặc lý do. Với câu hỏi về thói quen, nói rõ khi nào, ở đâu hoặc với ai.' },
      { title: 'Phần 2 · Thảo luận giải pháp', text: 'Chọn một phương án và nêu hai tiêu chí phù hợp với tình huống. Giải thích vì sao hai phương án còn lại kém phù hợp trong tình huống cụ thể.' },
      { title: 'Phần 3 · Phát triển chủ đề', text: 'Nêu ý chính, giải thích và đưa ví dụ. Khi gặp câu hỏi tiếp nối, trả lời ngay bằng một luận điểm rồi mở rộng theo kinh nghiệm của bạn.' },
    ],
    example: '“I would choose the library because it is free and easy to reach. A café would be noisier, and studying at home might be difficult for students who share a room.”',
    fix: 'Ghi âm một phút, nghe lại và đánh dấu chỗ ngập ngừng. Tập lại với ba từ khóa, chia lời nói thành các cụm ngắn và nhấn vào từ mang thông tin chính.',
  },
};

const officialFormat = 'https://vstep.ftu.edu.vn/ky-thi-vstep/cau-truc-de-thi-vstep/cau-truc-de-thi-bac-3-5-cua-bai-thi-danh-gia-nang-luc-ngoai-ngu-tieng-anh-tu-bac-3-den-bac-5-theo-khung-nlnn-6-bac-dung-cho-viet-nam/';
const forumCountability = 'https://www.forumflashstudy.com/roadmap/ngu-phap/a1/a1-countability';
const grammarNotes = [
  {
    title: 'Danh từ đếm được và không đếm được',
    rule: 'Dùng many với danh từ đếm được số nhiều và much với danh từ không đếm được. Những từ như equipment, information và advice thường giữ nguyên dạng. Khi cần chỉ số lượng cụ thể, đếm bằng đơn vị như two pieces of equipment.',
    question: 'The coordinator sent us several informations about the schedule.',
    answer: 'The coordinator sent us a lot of information about the schedule.',
    explanation: 'Trong câu này, information không có dạng số nhiều. A lot of dùng được với danh từ không đếm được.',
  },
  {
    title: 'Hòa hợp giữa chủ ngữ và động từ',
    rule: 'Tìm danh từ chính của cụm chủ ngữ trước khi chia động từ. Cụm giới từ đứng sau danh từ chính có thể chứa một danh từ ở số khác.',
    question: 'The list of proposed changes are ready for discussion.',
    answer: 'The list of proposed changes is ready for discussion.',
    explanation: 'Danh từ chính là list ở số ít. Changes nằm trong cụm of proposed changes nên động từ theo list.',
  },
  {
    title: 'Nối nguyên nhân, kết quả và ý đối lập',
    rule: 'Dùng because để giới thiệu nguyên nhân, so để dẫn tới kết quả và although để mở đầu một ý nhượng bộ. Mỗi câu cần thể hiện rõ quan hệ giữa hai ý.',
    question: 'Because the hall was full, so the organisers opened another room.',
    answer: 'Because the hall was full, the organisers opened another room.',
    explanation: 'Because đã liên kết nguyên nhân với mệnh đề chính. Bạn cũng có thể bắt đầu bằng The hall was full rồi dùng so để dẫn vào kết quả.',
  },
];

const examNumber = (id: number) => String(id).padStart(2, '0');
const normalize = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd');

export default function Dashboard({ view, onNavigate, examCatalog, onStart, onRotate, onStartFull, onRotateFull, onResumeFull, onAccount, username, canManage, activeMode, history, target, targetDate, onTargetChange, children }: DashboardProps) {
  const [query, setQuery] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<DashboardSkill | 'all'>('all');
  const [level, setLevel] = useState('all');
  const [mode, setMode] = useState<StudyMode | 'full'>('practice');
  const searchRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const focusSearch = useRef(false);
  const searchId = useId();
  const levelId = useId();
  const selectedView = view === 'practice' || view === 'full-exam' ? 'exams' : view;
  const currentPage = view === 'full-exam' ? 'Thi thử trọn bộ' : view === 'practice' ? activeMode === 'exam' ? 'Thi thử' : 'Luyện tập' : view === 'account' ? 'Tài khoản' : view === 'admin' ? 'Quản trị' : navigation.find(item => item.view === view)?.label;
  const completions = new Set(history.map(item => `${item.examId}-${item.skill}`));
  const completedByExam = examCatalog.map(exam => skills.filter(skill => completions.has(`${exam.id}-${skill.id}`)).length);
  const completedSections = completedByExam.reduce((total, count) => total + count, 0);
  const completedExams = completedByExam.filter(count => count === skills.length).length;
  const latest = [...history].sort((a, b) => b.date.localeCompare(a.date))[0];
  const levels = [...new Set(examCatalog.map(exam => exam.level))];
  const searchQuery = normalize(query);
  const shownExams = examCatalog.filter(exam => {
    const searchText = normalize(`Đề ${examNumber(exam.id)} ${exam.id} ${exam.title} ${exam.topic} ${exam.level}`);
    return searchText.includes(searchQuery) && (level === 'all' || exam.level === level);
  });
  const practiceSkill = selectedSkill === 'all' ? 'listening' : selectedSkill;

  useEffect(() => {
    if (view !== 'exams' || !focusSearch.current) return;
    searchRef.current?.focus();
    focusSearch.current = false;
  }, [view]);

  function openExams(skill: DashboardSkill | 'all' = 'all', filter = '', focus = false) {
    setQuery(filter);
    setSelectedSkill(skill);
    setLevel('all');
    if (focus && view === 'exams') searchRef.current?.focus();
    else focusSearch.current = focus;
    onNavigate('exams');
  }

  function theory() {
    return (
      <div className="vs-theory">
        <div className="vs-page-intro">
          <h1>Ôn lý thuyết</h1>
          <p>Cách làm bài, ví dụ và bài tập tự sửa cho từng kỹ năng.</p>
        </div>
        <nav className="vs-theory-jump" aria-label="Chuyên đề ôn tập">
          {skills.map(({ id, name, icon: Icon }) => (
            <a data-skill={id} href={`#theory-${id}`} key={id}><span className="vs-skill-icon"><Icon aria-hidden="true" /></span>{name}</a>
          ))}
          <a href="#theory-grammar"><span className="vs-skill-icon"><FileText aria-hidden="true" /></span>Ngữ pháp</a>
        </nav>
        <div className="vs-theory-lessons">
          {skills.map(({ id, name, english, duration, volume, icon: Icon }) => {
            const lesson = lessons[id];
            return (
              <article className="vs-panel vs-theory-article" data-skill={id} id={`theory-${id}`} tabIndex={-1} key={id}>
                <div className="vs-theory-heading">
                  <div className="vs-skill-icon"><Icon aria-hidden="true" /></div>
                  <div><div className="vs-skill-subtitle">{name} · {english}</div><h2>{lesson.title}</h2></div>
                  <div className="vs-pill"><Clock3 size={15} aria-hidden="true" />{duration} · {volume}</div>
                </div>
                <p>{lesson.summary}</p>
                <ol className="vs-theory-steps">
                  {lesson.steps.map(step => <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}
                </ol>
                <div className="vs-theory-example"><h3>Ví dụ</h3><p>{lesson.example}</p></div>
                <h3>Tự sửa lỗi</h3><p>{lesson.fix}</p>
                {(id === 'writing' || id === 'speaking') && <p><a className="vs-inline-link" href="#theory-grammar">Ôn ngữ pháp qua lỗi thường gặp</a></p>}
                <button type="button" className="vs-action vs-action-primary" onClick={() => openExams(id)}>Luyện {name.toLowerCase()}</button>
              </article>
            );
          })}
          <article className="vs-panel vs-theory-article" id="theory-grammar" tabIndex={-1}>
            <div className="vs-theory-heading">
              <div className="vs-skill-icon"><FileText aria-hidden="true" /></div>
              <div><h2>Ngữ pháp qua lỗi thường gặp</h2></div>
            </div>
            <p>Thử sửa từng câu tiếng Anh, rồi mở lời giải để đối chiếu.</p>
            <div className="vs-grammar-notes">
              {grammarNotes.map(({ title, rule, question, answer, explanation }) => (
                <section key={title}>
                  <h3>{title}</h3>
                  <p>{rule}</p>
                  <p className="vs-grammar-question" lang="en">{question}</p>
                  <details>
                    <summary>Xem cách sửa</summary>
                    <p><strong lang="en">{answer}</strong></p>
                    <p>{explanation}</p>
                  </details>
                </section>
              ))}
            </div>
            <p className="vs-source">Tham khảo chủ điểm danh từ của ForumFlash. <a href={forumCountability} target="_blank" rel="noreferrer">Danh từ đếm được và không đếm được</a></p>
          </article>
        </div>
        <p className="vs-source">Định dạng và thời lượng theo tài liệu của Trung tâm Khảo thí Đại học Ngoại thương. <a href={officialFormat} target="_blank" rel="noreferrer">Cấu trúc VSTEP bậc 3–5</a></p>
      </div>
    );
  }

  function exams() {
    return (
      <>
        <div className="vs-page-intro">
          <h1>Ngân hàng đề</h1>
          <p>Chọn một bộ đề và kỹ năng bạn muốn luyện.</p>
          {onResumeFull && <button className="vs-action vs-action-secondary" type="button" onClick={onResumeFull}><Clock3 size={17} /> Tiếp tục thi trọn bộ</button>}
        </div>
        <div className="vs-panel vs-filter-panel">
          <div className="vs-filters" role="group" aria-label="Chế độ làm bài">
            <button type="button" className="vs-filter" aria-pressed={mode === 'practice'} onClick={() => setMode('practice')}>Luyện tập</button>
            <button type="button" className="vs-filter" aria-pressed={mode === 'exam'} onClick={() => setMode('exam')}><Clock3 size={17} aria-hidden="true" /> Thi thử</button>
            <button type="button" className="vs-filter" aria-pressed={mode === 'full'} onClick={() => setMode('full')}><GraduationCap size={17} aria-hidden="true" /> Thi thử trọn bộ</button>
          </div>
          <p className="vs-mode-description">{mode === 'full' ? 'Thi liên tiếp Nghe, Đọc, Viết và Nói trong cùng một đề. Nhận điểm tổng và bậc VSTEP sau khi nộp đủ bốn kỹ năng.' : mode === 'exam' ? 'Làm bài tính giờ theo từng kỹ năng. Phần Nghe phát liền từng phần, mỗi phần một lượt.' : 'Làm theo tốc độ của bạn, nghe lại từng đoạn và xem gợi ý khi cần.'}</p>
          {mode === 'full' && <TargetPicker target={target} targetDate={targetDate} onTargetChange={onTargetChange} />}
          <div className="vs-filter-row">
            <div className="vs-search-field">
              <label htmlFor={searchId}>Tìm bộ đề</label>
              <div className="vs-search-input"><Search size={18} aria-hidden="true" /><input id={searchId} ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="Nhập mã đề hoặc chủ đề" type="search" /></div>
            </div>
            {levels.length > 1 && <div><label htmlFor={levelId}>Cấp độ</label><select id={levelId} value={level} onChange={event => setLevel(event.target.value)}><option value="all">Tất cả cấp độ</option>{levels.map(value => <option key={value}>{value}</option>)}</select></div>}
          </div>
          {mode !== 'full' && <div className="vs-filters" role="group" aria-label="Lọc theo kỹ năng">
            <button type="button" className="vs-filter" aria-pressed={selectedSkill === 'all'} onClick={() => setSelectedSkill('all')}>Tất cả kỹ năng</button>
            {skills.map(({ id, name, icon: Icon }) => <button key={id} type="button" className="vs-filter" aria-pressed={selectedSkill === id} onClick={() => setSelectedSkill(id)}><Icon size={17} aria-hidden="true" />{name}</button>)}
          </div>}
        </div>
        <div className="vs-exam-summary"><p className="vs-results-count" aria-live="polite">{shownExams.length} bộ đề</p>
          {shownExams.length > 0 && <button type="button" className="vs-action vs-action-secondary" disabled={mode === 'full' && !onStartFull} onClick={() => {
            const pool = shownExams.map(({ id }) => id);
            if (mode === 'full') onRotateFull(pool);
            else onRotate(pool, practiceSkill, mode);
          }}><Shuffle size={17} aria-hidden="true" /> Đề luân phiên · {mode === 'full' ? 'Trọn bộ' : skills.find(({ id }) => id === practiceSkill)?.name}</button>}
        </div>
        <div className="vs-exam-grid">
          {shownExams.map(exam => (
            <article className="vs-panel vs-exam-card" key={exam.id}>
              <div className="vs-exam-card-meta"><span className="vs-exam-code">Đề {examNumber(exam.id)}</span><span className="vs-pill">{exam.level}</span></div>
              <h2>{exam.title}</h2>
              <p>{exam.topic}</p>
              {mode === 'full' ? <button type="button" className="vs-action vs-action-secondary" disabled={!onStartFull} aria-label={`Thi trọn bộ đề ${examNumber(exam.id)}`} onClick={() => onStartFull?.(exam.id)}><Clock3 size={17} /> Thi trọn bộ · 4 kỹ năng</button> : <div className="vs-exam-actions">
                {skills.filter(skill => selectedSkill === 'all' || skill.id === selectedSkill).map(({ id, name, icon: Icon }) => (
                  <button type="button" data-skill={id} className="vs-exam-action" aria-label={`${mode === 'exam' ? 'Thi thử' : 'Luyện'} ${name.toLowerCase()} đề ${examNumber(exam.id)}`} onClick={() => onStart(exam.id, id, mode)} key={id}><Icon size={17} aria-hidden="true" />{name}</button>
                ))}
              </div>}
            </article>
          ))}
        </div>
        {shownExams.length === 0 && <div className="vs-panel vs-empty"><h2>Chưa tìm thấy bộ đề</h2><p>Thử nhập một chủ đề khác hoặc đặt lại bộ lọc.</p><button type="button" className="vs-action vs-action-secondary" onClick={() => openExams()}>Đặt lại bộ lọc</button></div>}
      </>
    );
  }

  function home() {
    return (
      <>
        <section className="vs-hero" aria-labelledby="vs-hero-title">
          <div className="vs-hero-image" aria-hidden="true" />
          <div className="vs-hero-content">
            <div className="vs-hero-level"><GraduationCap size={19} aria-hidden="true" /> VSTEP bậc 3–5</div>
            <h1 id="vs-hero-title">Vững 4 kỹ năng,<br />sẵn sàng thi VSTEP.</h1>
            <p>Luyện với {examCatalog.length} bộ đề, xem lời giải và ôn lại những điểm bạn còn sai.</p>
            <div className="vs-hero-actions">
              <button type="button" className="vs-action vs-hero-primary" onClick={() => openExams()}><FileText size={18} aria-hidden="true" /> Khám phá bộ đề</button>
              <button type="button" className="vs-action vs-hero-secondary" onClick={() => { openExams(); setMode('full'); }}><Clock3 size={18} aria-hidden="true" /> Thi thử trọn bộ</button>
              <button type="button" className="vs-action vs-hero-secondary" onClick={() => onNavigate('theory')}><BookOpen size={18} aria-hidden="true" /> Ôn lý thuyết</button>
            </div>
          </div>
        </section>

        <section className="vs-home-section" aria-labelledby="vs-skills-title">
          <div className="vs-section-head">
            <div><h2 id="vs-skills-title">Luyện theo kỹ năng</h2><p>Chọn phần bạn muốn cải thiện hôm nay.</p></div>
          </div>
          <div className="vs-skill-grid">
            {skills.map(({ id, name, english, duration, volume, description, icon: Icon }) => (
              <button type="button" className="vs-panel vs-skill-card" data-skill={id} onClick={() => openExams(id)} key={id}>
                <span className="vs-skill-top"><span className="vs-skill-icon"><Icon aria-hidden="true" /></span><span className="vs-skill-duration"><Clock3 size={15} aria-hidden="true" />{duration}</span></span>
                <span className="vs-skill-name">{name} <span>{english}</span></span>
                <span className="vs-skill-description">{description}</span>
                <span className="vs-skill-bottom"><span>{volume}</span><ChevronRight size={19} aria-hidden="true" /></span>
              </button>
            ))}
          </div>
        </section>

        <div className="vs-home-lower">
          <section className="vs-panel vs-featured" aria-labelledby="vs-featured-title">
            <div className="vs-section-head"><h2 id="vs-featured-title">Bộ đề luyện tập</h2><button className="vs-text-link" type="button" onClick={() => openExams()}>Xem tất cả</button></div>
            <ul className="vs-featured-list">
              {examCatalog.slice(0, 3).map(exam => <li key={exam.id}><button type="button" onClick={() => openExams('all', `Đề ${examNumber(exam.id)}`)}><span className="vs-featured-icon"><FileText size={18} aria-hidden="true" /></span><span><strong>{exam.title}</strong><small>Đề {examNumber(exam.id)} · {exam.topic}</small></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}
            </ul>
          </section>

          <section className="vs-panel vs-home-progress" aria-labelledby="vs-progress-title">
            <div className="vs-progress-title"><div className="vs-skill-icon"><Target aria-hidden="true" /></div><h2 id="vs-progress-title">Tiến độ của bạn</h2></div>
            <div className="vs-progress-stat"><strong>{completedSections}</strong><span>phần đã hoàn thành</span></div>
            <progress max={Math.max(examCatalog.length * skills.length, 1)} value={completedSections} aria-label="Số phần đã hoàn thành" />
            <p>{completedExams}/{examCatalog.length} bộ đề hoàn thành cả 4 kỹ năng</p>
            {latest && <p>Lần gần nhất · {skills.find(skill => skill.id === latest.skill)?.name} · {latest.score.toLocaleString('vi-VN')}/10</p>}
            <button className="vs-text-link" type="button" onClick={() => onNavigate('history')}>Xem lịch sử</button>
          </section>
        </div>
      </>
    );
  }

  return (
    <div className="vs-shell">
      <a href="#vs-main" className="vs-skip" onClick={event => { event.preventDefault(); mainRef.current?.focus(); }}>Đến nội dung chính</a>
      <aside className="vs-sidebar">
        <button type="button" className="vs-brand" onClick={() => onNavigate('home')} aria-label="VSTEP Studio, về trang chủ">
          <span className="vs-brand-symbol"><AudioLines aria-hidden="true" size={24} /></span>
          <span className="vs-brand-name">VSTEP<span>Studio</span></span>
        </button>
        <nav className="vs-nav" aria-label="Điều hướng chính">
          {navigation.map(({ view: next, label, short, icon: Icon }) => (
            <button className="vs-nav-button" aria-current={selectedView === next ? 'page' : undefined} type="button" onClick={() => next === 'exams' ? openExams() : onNavigate(next)} key={next}>
              <Icon size={20} aria-hidden="true" /><span className="vs-nav-long">{label}</span><span className="vs-nav-short">{short}</span>
            </button>
          ))}
          {canManage && <button className="vs-nav-button vs-admin-nav" aria-current={view === 'admin' ? 'page' : undefined} type="button" onClick={() => onNavigate('admin')}><Shield size={20} aria-hidden="true" /><span>Quản trị</span></button>}
        </nav>
        <div className="vs-sidebar-target"><GraduationCap size={20} aria-hidden="true" /><span><strong>VSTEP 3–5</strong><small>Trình độ B1 · B2 · C1</small></span></div>
      </aside>

      <div className="vs-body">
        <header className="vs-topbar">
          <div className="vs-breadcrumb"><span>Không gian học tập</span><ChevronRight size={17} aria-hidden="true" /><strong>{currentPage}</strong></div>
          <button type="button" className="vs-brand vs-mobile-brand" onClick={() => onNavigate('home')} aria-label="VSTEP Studio, về trang chủ"><span className="vs-brand-symbol"><AudioLines aria-hidden="true" size={22} /></span><span className="vs-brand-name">VSTEP<span>Studio</span></span></button>
          <div className="vs-top-actions">
            <button type="button" className="vs-search-toggle" onClick={() => openExams('all', '', true)} aria-label="Tìm bộ đề"><Search size={19} aria-hidden="true" /><span>Tìm bộ đề</span></button>
            {canManage && <button type="button" className="vs-account-button vs-admin-mobile" onClick={() => onNavigate('admin')} aria-label="Quản trị" aria-current={view === 'admin' ? 'page' : undefined}><Shield size={18} aria-hidden="true" /><span>Quản trị</span></button>}
            <button type="button" className="vs-account-button" onClick={() => onAccount('login')} aria-label={username ? `Tài khoản ${username}` : 'Đăng nhập'}><UserRound size={18} aria-hidden="true" /><span>{username ?? 'Đăng nhập'}</span></button>
            {!username && <button type="button" className="vs-account-button vs-register" onClick={() => onAccount('register')}>Đăng ký</button>}
          </div>
        </header>
        <main id="vs-main" ref={mainRef} className="vs-main" tabIndex={-1}>
          {view === 'home' && home()}
          {view === 'exams' && exams()}
          {view === 'theory' && theory()}
          {(view === 'practice' || view === 'materials' || view === 'history' || view === 'plan' || view === 'account' || view === 'full-exam' || view === 'admin') && children}
        </main>
      </div>
    </div>
  );
}
