import { ArrowRight, BookOpen, CalendarDays, Check, Clock3, Route } from 'lucide-react';
import { useEffect, useState } from 'react';
import { completedFullExams, type AccountAttempt, type AccountProgress, type FullExamSummary } from '../content/account';
import { calendarDate, calendarDay, vietnamDay } from '../content/calendar';
import type { ExamSummary, Skill } from '../content/types';
import TargetPicker, { type TargetProps } from './TargetPicker';
import { buildRoadmap } from './daily-roadmap';
import { studyDrill } from './study-plan';
import { formatScore, skillNames } from './study';
import './roadmap.css';

const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: '2-digit', day: '2-digit' });
const longDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', weekday: 'long', month: '2-digit', day: '2-digit' });
const examNumber = (id: number) => String(id).padStart(2, '0');

type Props = TargetProps & {
  history: AccountAttempt[];
  saved?: FullExamSummary[];
  progress: AccountProgress[];
  catalog: ExamSummary[];
  hasPending: boolean;
  selectedDay?: number;
  onDayChange: (day: number) => void;
  onPractice: (examId: number, skill: Skill) => void;
  onReview: (entry: AccountAttempt) => void;
  onMock: (examId: number) => void;
};

export default function Roadmap({ target, targetDate, onTargetChange, history, saved, progress, catalog, hasPending, selectedDay, onDayChange, onPractice, onReview, onMock }: Props) {
  const [today, setToday] = useState(() => vietnamDay(Date.now()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(vietnamDay(Date.now())), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const header = <header className="work-heading"><span className="work-heading-icon"><Route size={24} aria-hidden="true" /></span>
    <div><h1>Lộ trình ôn VSTEP</h1><p>Bài luyện hằng ngày theo điểm thi trọn bộ và mục tiêu của bạn.</p></div>
  </header>;
  const picker = <TargetPicker target={target} targetDate={targetDate} onTargetChange={onTargetChange} />;
  if (!target) return <div className="work-stack">{header}<section className="work-panel work-stack" aria-label="Chọn mục tiêu ôn tập">
    {picker}<p className="work-muted">Chọn B1, B2 hoặc C1 để xem bài luyện cho từng ngày.</p>
  </section></div>;

  const plan = buildRoadmap(catalog, completedFullExams(history, saved), target, today, targetDate ? calendarDay(targetDate) : undefined);
  const { days, latest, comparison, nextMock, recent, ranking, balanced } = plan;
  const session = days.find(({ day }) => day === selectedDay) ?? days.find(({ day }) => day === today);
  if (!session || !nextMock) return <div className="work-stack">{header}<p className="work-panel work-empty" role="status">Đang tải bài luyện…</p></div>;

  const previousSessions = days.filter(({ skill, day }) => skill === session.skill && day < session.day).length;
  const reviews = recent.flatMap(({ run }) => {
    const entry = history.find((attempt) => attempt.examId === run.examId && attempt.fullExamId === run.fullExamId && attempt.skill === session.skill && attempt.grade.items.length);
    return entry ? [entry] : [];
  });
  const earlier = reviews.length ? reviews[previousSessions % reviews.length] : undefined;
  const drill = earlier && studyDrill(session.skill, earlier.grade);
  const firstDay = days[0].day;
  const done = progress.filter(({ date }) => Number.isFinite(Date.parse(date)) && vietnamDay(Date.parse(date)) >= firstDay);
  const finished = ({ exam, skill }: typeof session) => done.some(({ examId, skill: practiced }) => exam.id === examId && practiced === skill);

  return <div className="work-stack work-roadmap">
    {header}
    <section className="work-panel work-stack work-roadmap-overview" aria-label="Mục tiêu và kỹ năng ưu tiên">
      <div className="work-review-head">{picker}{latest && comparison?.missing !== undefined && <p className="work-roadmap-gap" role="status">
        Lần gần nhất <strong>{formatScore(latest.result.overall)}/10</strong> · {comparison.missing ? `Còn thiếu ${formatScore(comparison.missing)} điểm tổng` : `Đã đạt mục tiêu ${target}`}
      </p>}</div>
      {latest ? <>
        <div><h2>{balanced ? 'Ôn đều bốn kỹ năng' : `Ưu tiên ${skillNames[ranking[0].skill]} và ${skillNames[ranking[1].skill]}`}</h2>
          <p className="work-muted">{recent.length === 1 ? 'Dựa trên lần thi trọn bộ gần nhất.' : `Điểm trung bình của ${recent.length} lần thi gần nhất, với trọng số cao hơn cho lần thi mới hơn.`}</p>
        </div>
        <dl className="work-roadmap-ranking">{ranking.map(({ skill, score }, i) => <div key={skill} data-priority={!balanced && i < 2}>
          <dt>{skillNames[skill]}</dt><dd>{formatScore(score!)}/10</dd>
        </div>)}</dl>
      </> : <div><h2>Ôn đều và làm bài đánh giá đầu vào</h2><p className="work-muted">Bạn có thể bắt đầu bài luyện bên dưới. Khi có điểm thi trọn bộ, lịch sẽ ưu tiên các kỹ năng còn yếu.</p></div>}
    </section>

    <section className="work-panel work-stack work-roadmap-week" aria-labelledby="roadmap-week-title">
      <header className="work-review-head"><h2 id="roadmap-week-title"><CalendarDays size={20} aria-hidden="true" /> {days.length === 7 ? 'Lịch ôn 7 ngày' : 'Lịch ôn tới hạn mục tiêu'}</h2>
        <span className="work-muted">{days.filter(finished).length}/{days.length} bài đã nộp</span>
      </header>
      <div className="work-roadmap-days" role="group" aria-label="Chọn ngày học">{days.map((day) => <button key={day.day} type="button" aria-pressed={day.day === session.day}
        aria-label={`${day.day === today ? 'Hôm nay, ' : ''}${longDate.format(calendarDate(day.day))}, ${skillNames[day.skill]}${finished(day) ? ', đã nộp' : ''}`}
        onClick={() => onDayChange(day.day)}>
        <span>{day.day === today ? 'Hôm nay' : shortDate.format(calendarDate(day.day))}</span><strong>{skillNames[day.skill]}</strong>
        {finished(day) && <Check size={14} className="work-roadmap-check" aria-hidden="true" />}
      </button>)}</div>
      <article className="work-roadmap-task" aria-labelledby="roadmap-task-title">
        <div className="work-roadmap-meta">
          <span className="work-tag">{skillNames[session.skill]}</span>
          <span><Clock3 size={16} aria-hidden="true" /> Khoảng {session.minutes} phút</span>
          <time dateTime={calendarDate(session.day).toISOString().slice(0, 10)}>{longDate.format(calendarDate(session.day))}</time>
        </div>
        <h3 id="roadmap-task-title">{session.title}</h3>
        <p className="work-roadmap-exam">Đề {examNumber(session.exam.id)} · {session.exam.title}</p>
        <p>{session.task}</p>
        <div className="work-actions">
          <button type="button" className="work-button" onClick={() => onPractice(session.exam.id, session.skill)}>{finished(session) ? 'Luyện lại' : 'Mở bài luyện'} <ArrowRight size={17} aria-hidden="true" /></button>
          <a className="work-button work-secondary" href={drill?.theory ?? `#theory-${session.skill}`}><BookOpen size={17} aria-hidden="true" /> Ôn lý thuyết</a>
        </div>
        {earlier && drill && <aside className="work-roadmap-feedback" aria-label="Ôn từ kết quả thi gần đây">
          <h4>{drill.title}</h4>
          <p className="work-muted">Từ đề {examNumber(earlier.examId)} · {drill.evidence}</p>
          <p>{drill.action}</p>
          <button type="button" className="work-button work-secondary" onClick={() => onReview(earlier)}>{drill.review?.label ?? 'Xem kết quả kỹ năng'}</button>
        </aside>}
      </article>
    </section>
    <section className="work-panel work-review-head" aria-label="Kiểm tra tiến độ">
      <div><h2>{latest ? 'Đo lại sau một chu kỳ ôn' : 'Đánh giá đầu vào'}</h2><p className="work-muted">Lộ trình cập nhật khi bạn hoàn thành một lần thi trọn bộ.</p></div>
      <button type="button" className="work-button work-secondary" onClick={() => onMock(nextMock.id)}>
        {hasPending ? 'Tiếp tục thi trọn bộ' : `Thi trọn bộ đề ${examNumber(nextMock.id)}`} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </section>
  </div>;
}
