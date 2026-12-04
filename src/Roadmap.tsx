import { ArrowRight, BookOpen, CalendarDays, Check, Clock3, Route } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { completedFullExams, dailyStudyBudget, isDailyStudyMinutes, type AccountAttempt, type AccountProgress, type FullExamSummary } from '../content/account';
import { calendarDate, calendarDay, vietnamDay } from '../content/calendar';
import type { ExamSummary, Skill } from '../content/types';
import RoadmapEstimate from './RoadmapEstimate';
import TargetPicker, { type TargetProps } from './TargetPicker';
import { buildRoadmap, type RoadmapSession } from './daily-roadmap';
import { estimateGoal } from './goal-estimate';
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

export default function Roadmap({ target, targetDate, dailyStudyMinutes, onTargetChange, history, saved, progress, catalog, hasPending, selectedDay, onDayChange, onPractice, onReview, onMock }: Props) {
  const [today, setToday] = useState(() => vietnamDay(Date.now()));
  const budgetId = useId();
  const [draftMinutes, setDraftMinutes] = useState<string>();
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetError, setBudgetError] = useState('');
  const budget = isDailyStudyMinutes(dailyStudyMinutes) ? dailyStudyMinutes : dailyStudyBudget.defaultMinutes;
  const budgetValue = draftMinutes ?? String(budget);

  useEffect(() => {
    const timer = window.setInterval(() => setToday(vietnamDay(Date.now())), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function saveBudget() {
    const minutes = Number(budgetValue);
    if (!onTargetChange || savingBudget || !isDailyStudyMinutes(minutes)) return;
    setBudgetError('');
    setSavingBudget(true);
    try {
      await onTargetChange(undefined, undefined, minutes);
      setDraftMinutes(undefined);
    } catch (error) {
      setBudgetError(error instanceof Error ? error.message : 'Chưa lưu được số phút ôn mỗi ngày.');
    } finally {
      setSavingBudget(false);
    }
  }

  const header = <header className="work-heading"><span className="work-heading-icon"><Route size={24} aria-hidden="true" /></span>
    <div><h1>Lộ trình ôn VSTEP</h1><p>Xếp một kỹ năng chính và một kỹ năng phụ mỗi ngày theo mục tiêu và thời gian bạn có.</p></div>
  </header>;
  const picker = <TargetPicker target={target} targetDate={targetDate} onTargetChange={onTargetChange} />;
  const budgetForm = <form className="work-roadmap-budget" onSubmit={(event) => { event.preventDefault(); void saveBudget(); }}>
    <label htmlFor={budgetId}>Số phút ôn mỗi ngày</label>
    <input id={budgetId} className="work-input" type="number" inputMode="numeric" required min={dailyStudyBudget.min} max={dailyStudyBudget.max} step={1}
      value={budgetValue} disabled={savingBudget || !onTargetChange} onChange={(event) => { setDraftMinutes(event.target.value); setBudgetError(''); }} />
    <button type="submit" className="work-button work-secondary" disabled={!onTargetChange || savingBudget || Number(budgetValue) === budget}>
      {savingBudget ? 'Đang lưu…' : 'Lưu thời gian'}
    </button>
    {budgetError && <p className="work-error" role="alert">{budgetError}</p>}
  </form>;
  if (!target) return <div className="work-stack">{header}<section className="work-panel work-stack" aria-label="Chọn mục tiêu ôn tập">
    {picker}{budgetForm}<p className="work-muted">Chọn B1, B2 hoặc C1 để xem bài luyện cho từng ngày.</p>
  </section></div>;

  const targetDay = targetDate ? calendarDay(targetDate) : undefined;
  const completed = completedFullExams(history, saved);
  const plan = buildRoadmap(catalog, completed, target, today, targetDay, budget);
  const { days, latest, comparison, nextMock, recent, ranking, balanced } = plan;
  const session = days.find(({ day }) => day === selectedDay) ?? days.find(({ day }) => day === today);
  if (!session || !nextMock) return <div className="work-stack">{header}<p className="work-panel work-empty" role="status">Đang tải bài luyện…</p></div>;

  const firstDay = days[0].day;
  const done = progress.filter(({ date }) => Number.isFinite(Date.parse(date)) && vietnamDay(Date.parse(date)) >= firstDay);
  const finished = ({ exam, skill }: RoadmapSession) => done.some(({ examId, skill: practiced }) => exam.id === examId && practiced === skill);
  const submitted = days.flatMap(({ primary, secondary }) => [primary, secondary]).filter(finished).length;

  return <div className="work-stack work-roadmap">
    {header}
    <section className="work-panel work-stack work-roadmap-overview" aria-label="Mục tiêu và kỹ năng ưu tiên">
      <div className="work-review-head">{picker}{latest && comparison?.missing !== undefined && <p className="work-roadmap-gap" role="status">
        Lần gần nhất <strong>{formatScore(latest.result.overall)}/10</strong> · {comparison.missing ? `Còn thiếu ${formatScore(comparison.missing)} điểm tổng` : `Đã đạt mục tiêu ${target}`}
      </p>}</div>
      {budgetForm}
      {latest ? <>
        <div><h2>{balanced ? 'Ôn đều bốn kỹ năng' : `Ưu tiên ${skillNames[ranking[0].skill]} và ${skillNames[ranking[1].skill]}`}</h2>
          <p className="work-muted">{recent.length === 1 ? 'Dựa trên lần thi trọn bộ gần nhất.' : `Điểm trung bình của ${recent.length} lần thi gần nhất, với trọng số cao hơn cho lần thi mới hơn.`}</p>
        </div>
        <dl className="work-roadmap-ranking">{ranking.map(({ skill, score }, i) => <div key={skill} data-priority={!balanced && i < 2}>
          <dt>{skillNames[skill]}</dt><dd>{formatScore(score!)}/10</dd>
        </div>)}</dl>
      </> : <div><h2>Ôn đều và làm bài đánh giá đầu vào</h2><p className="work-muted">Bạn có thể bắt đầu bài luyện bên dưới. Khi có điểm thi trọn bộ, lịch sẽ ưu tiên các kỹ năng còn yếu.</p></div>}
    </section>

    <RoadmapEstimate target={target} targetDate={targetDate} budget={budget}
      estimate={estimateGoal(completed, target, today, targetDay, budget)} priorities={balanced ? [] : ranking.slice(0, 2).map(({ skill }) => skill)} />

    <section className="work-panel work-stack work-roadmap-week" aria-labelledby="roadmap-week-title">
      <header className="work-review-head"><h2 id="roadmap-week-title"><CalendarDays size={20} aria-hidden="true" /> {days.length === 7 ? 'Lịch ôn 7 ngày' : 'Lịch ôn tới hạn mục tiêu'}</h2>
        <span className="work-muted">{submitted}/{days.length * 2} bài đã nộp</span>
      </header>
      <div className="work-roadmap-days" role="group" aria-label="Chọn ngày học">{days.map(({ day, primary, secondary }) => <button key={day} type="button" aria-pressed={day === session.day}
        aria-label={`${day === today ? 'Hôm nay, ' : ''}${longDate.format(calendarDate(day))}, chính ${skillNames[primary.skill]}, phụ ${skillNames[secondary.skill]}${finished(primary) && finished(secondary) ? ', đã nộp cả hai bài' : ''}`}
        onClick={() => onDayChange(day)}>
        <span>{day === today ? 'Hôm nay' : shortDate.format(calendarDate(day))}</span><strong>{skillNames[primary.skill]}</strong>
        <small>Phụ · {skillNames[secondary.skill]}</small>
        {finished(primary) && finished(secondary) && <Check size={14} className="work-roadmap-check" aria-hidden="true" />}
      </button>)}</div>
      <div className="work-roadmap-meta">
        <time dateTime={calendarDate(session.day).toISOString().slice(0, 10)}>{longDate.format(calendarDate(session.day))}</time>
        <span><Clock3 size={16} aria-hidden="true" /> Tổng {session.primary.minutes + session.secondary.minutes} phút</span>
      </div>
      <div className="work-roadmap-lessons">{[session.primary, session.secondary].map((lesson, index) => {
        const previousSessions = days.filter(({ day, primary, secondary }) => day < session.day && (primary.skill === lesson.skill || secondary.skill === lesson.skill)).length;
        const reviews = recent.flatMap(({ run }) => {
          const entry = history.find((attempt) => attempt.examId === run.examId && attempt.fullExamId === run.fullExamId && attempt.skill === lesson.skill && attempt.grade.items.length);
          return entry ? [entry] : [];
        });
        const earlier = reviews.length ? reviews[previousSessions % reviews.length] : undefined;
        const drill = earlier && studyDrill(lesson.skill, earlier.grade);
        const role = index === 0 ? 'Kỹ năng chính' : 'Kỹ năng phụ';
        return <article key={lesson.skill} className="work-roadmap-task" aria-label={`${role} · ${skillNames[lesson.skill]}`}>
          <div className="work-roadmap-meta">
            <span className="work-tag">{role} · {skillNames[lesson.skill]}</span>
            <span><Clock3 size={16} aria-hidden="true" /> {lesson.minutes} phút</span>
          </div>
          <h3>{lesson.title}</h3>
          <p className="work-roadmap-exam">Đề {examNumber(lesson.exam.id)} · {lesson.exam.title}</p>
          <p>{lesson.task}</p>
          <div className="work-actions">
            <button type="button" className="work-button" onClick={() => onPractice(lesson.exam.id, lesson.skill)}>{finished(lesson) ? 'Luyện lại' : 'Mở bài luyện'} <ArrowRight size={17} aria-hidden="true" /></button>
            <a className="work-button work-secondary" href={drill?.theory ?? `#theory-${lesson.skill}`}><BookOpen size={17} aria-hidden="true" /> Ôn lý thuyết</a>
          </div>
          {earlier && drill && <aside className="work-roadmap-feedback" aria-label="Ôn từ kết quả thi gần đây">
            <h4>{drill.title}</h4>
            <p className="work-muted">Từ đề {examNumber(earlier.examId)} · {drill.evidence}</p>
            <p>{drill.action}</p>
            <button type="button" className="work-button work-secondary" onClick={() => onReview(earlier)}>{drill.review?.label ?? 'Xem kết quả kỹ năng'}</button>
          </aside>}
        </article>;
      })}</div>
    </section>
    <section className="work-panel work-review-head" aria-label="Kiểm tra tiến độ">
      <div><h2>{latest ? 'Đo lại sau một chu kỳ ôn' : 'Đánh giá đầu vào'}</h2><p className="work-muted">Lộ trình cập nhật khi bạn hoàn thành một lần thi trọn bộ.</p></div>
      <button type="button" className="work-button work-secondary" onClick={() => onMock(nextMock.id)}>
        {hasPending ? 'Tiếp tục thi trọn bộ' : `Thi trọn bộ đề ${examNumber(nextMock.id)}`} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </section>
  </div>;
}
