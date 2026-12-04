import { ArrowLeft, Award, BookOpen, Check, ChevronRight, Clock3, Lightbulb } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AccountAttempt } from '../content/account';
import { skills, type AccountGradeSync, type ExamSummary, type Grade, type Skill } from '../content/types';
import Practice from './Practice';
import TargetPicker, { type TargetProps } from './TargetPicker';
import { studyDrill } from './study-plan';
import { formatScore, skillNames } from './study';
import { compareVstepTarget, fullExamResult, vstepBands } from './vstep-score';

const minutes: Record<Skill, number> = { listening: 40, reading: 60, writing: 60, speaking: 12 };
const source = 'https://vstep.ftu.edu.vn/ky-thi-vstep/bang-quy-doi-diem/bang-diem-quy-doi-diem-bac-3-5-cua-bai-thi-danh-gia-nang-luc-ngoai-ngu-tieng-anh/';

type Props = TargetProps & {
  exam: ExamSummary;
  fullExamId: string;
  userId?: string;
  history: AccountAttempt[];
  onSubmit: (skill: Skill, grade: Grade, sync?: AccountGradeSync) => AccountAttempt;
  onExit: () => void;
  onRestart: () => void;
  onPractice: (skill: Skill) => void;
  onComplete: (id: string) => void;
};

export default function FullExam({ exam, fullExamId, userId, history, target, targetDate, onTargetChange, onSubmit, onExit, onRestart, onPractice, onComplete }: Props) {
  const [submitted, setSubmitted] = useState<AccountAttempt[]>([]);
  const [recordings, setRecordings] = useState<Partial<Record<Skill, Record<string, Blob>>>>({});
  const [review, setReview] = useState<{ skill: Skill; focusId?: string }>();
  const parts = new Map<Skill, AccountAttempt>();
  for (const entry of [...history, ...submitted]) {
    if (entry.fullExamId === fullExamId && entry.examId === exam.id) parts.set(entry.skill, entry);
  }
  const next = skills.find((skill) => !parts.has(skill));
  const result = next ? undefined : fullExamResult([...parts.values()]);
  const comparison = result ? compareVstepTarget(result, target) : undefined;
  const previous = review ? parts.get(review.skill) : undefined;

  useEffect(() => {
    if (next === undefined) onComplete(fullExamId);
  }, [next, fullExamId, onComplete]);

  if (result && previous) return <Practice key={`review-${previous.skill}`} examId={exam.id} skill={previous.skill} mode="exam" fullExamId={fullExamId} focusId={review?.focusId}
    userId={userId} previousGrade={previous.grade} previousRecordings={recordings[previous.skill]} onBack={() => setReview(undefined)}
    onSubmit={() => {}} onRetry={onRestart} onNext={onRestart} />;

  return <section className="work-stack" aria-label="Thi thử trọn bộ">
    <button className="work-back" type="button" onClick={onExit}><ArrowLeft size={18} /> Ngân hàng đề</button>
    <header className="work-heading">
      <div className="work-heading-icon">{result ? <Award size={24} /> : <Clock3 size={24} />}</div>
      <div><h1>{result ? 'Kết quả thi thử trọn bộ' : 'Thi thử trọn bộ'}</h1><p>Đề {String(exam.id).padStart(2, '0')} · {exam.title}{!result && ' · Khoảng 172 phút'}</p></div>
    </header>
    {next && <>
      <ol className="work-panel work-full-steps" aria-label="Tiến trình bốn kỹ năng">{skills.map((skill) => <li key={skill} aria-current={skill === next ? 'step' : undefined}>
        <strong>{skillNames[skill]}</strong><small>{parts.has(skill) ? <><Check size={14} /> Đã nộp</> : `${minutes[skill]} phút`}</small>
      </li>)}</ol>
      <Practice key={next} examId={exam.id} skill={next} mode="exam" userId={userId} fullExamId={fullExamId} onBack={onExit}
        onRetry={onRestart} onNext={onRestart} onSubmit={(grade, sync, clips) => {
          const entry = onSubmit(next, grade, sync);
          setSubmitted((current) => [...current.filter(({ skill }) => skill !== next), entry]);
          if (clips && Object.keys(clips).length) setRecordings((current) => ({ ...current, [next]: clips }));
        }} />
    </>}
    {result && comparison && <>
      <div className="work-panel work-result-summary work-full-summary">
        <div className="work-score"><strong>{formatScore(result.overall)}</strong><span>/ 10</span></div>
        <div><h2>Điểm tổng · {result.band.label}</h2><p>Trung bình 4 kỹ năng sau khi làm tròn. Điểm chấm tự động và bậc quy đổi dùng để tham khảo.</p></div>
        <div className="work-actions">
          <a className="work-button" href="#plan">Xem lộ trình ôn</a>
          <a className="work-button work-secondary" href="#history">Xem tiến độ</a>
          <button type="button" className="work-button work-secondary" onClick={onRestart}>Thi lại trọn bộ</button>
        </div>
      </div>
      <div className="work-full-score-grid">{result.parts.map(({ skill, score }) => <section className="work-panel work-full-score" key={skill}>
        <h2>{skillNames[skill]}</h2><div><strong>{formatScore(score)}</strong> / 10</div>
        <button type="button" className="work-button work-secondary" aria-label={`Xem chi tiết ${skillNames[skill]}`} onClick={() => { setReview({ skill }); window.scrollTo(0, 0); }}>Xem chi tiết <ChevronRight size={16} /></button>
      </section>)}</div>
      <section className="work-panel work-stack work-target-review" aria-labelledby="target-review-title">
        <div className="work-review-head">
          <h2 id="target-review-title"><Lightbulb size={22} /> Mục tiêu và bài ôn</h2>
          <TargetPicker target={target} targetDate={targetDate} onTargetChange={onTargetChange} />
        </div>
        <div className="work-target-facts" aria-live="polite">
          <div><strong>{comparison.missing === undefined ? 'Chọn mục tiêu để so điểm' : comparison.missing > 0 ? `Còn thiếu ${formatScore(comparison.missing)} điểm tổng` : `Đã đạt mục tiêu ${target}`}</strong>
            {comparison.threshold !== undefined && <p className="work-muted">Mục tiêu {target} từ {formatScore(comparison.threshold)}/10 điểm tổng.</p>}</div>
          <div><strong>{comparison.weakest.length === 4 ? 'Bốn kỹ năng đồng điểm' : `Điểm thấp nhất: ${comparison.weakest.map(({ skill }) => skillNames[skill]).join(', ')}`}</strong>
            <p className="work-muted">{formatScore(comparison.weakest[0].score)}/10 theo điểm từng kỹ năng.</p></div>
        </div>
        <div className="work-drill-grid">{comparison.weakest.map(({ skill }) => {
          const entry = parts.get(skill);
          if (!entry) return null;
          const drill = studyDrill(skill, entry.grade);
          return <article className="work-drill" key={skill}>
            <span className="work-tag">{skillNames[skill]}</span>
            <h3>{drill.title}</h3>
            <p>{drill.evidence}</p><p className="work-muted">{drill.action}</p>
            <div className="work-actions">
              {drill.review && <button type="button" className="work-button work-secondary" onClick={() => setReview({ skill, focusId: drill.review?.id })}>{drill.review.label}</button>}
              <a className="work-button work-secondary" href={drill.theory}><BookOpen size={17} /> Ôn lý thuyết</a>
              <button type="button" className="work-button" onClick={() => onPractice(skill)}>Luyện lại phần {skillNames[skill]}</button>
            </div>
          </article>;
        })}</div>
      </section>
      <section className="work-panel work-stack" aria-label="Quy đổi bậc VSTEP">
        <h2>Quy đổi bậc VSTEP</h2>
        <dl className="work-full-bands">{[...vstepBands].reverse().map((band) => <div key={band.label} className={band === result.band ? 'work-full-band-current' : undefined}>
          <dt>{band.label}{band === result.band && <Check size={16} />}</dt><dd>{band.range}</dd>
        </div>)}</dl>
        <p className="work-muted">Làm tròn từng kỹ năng đến 0,5 điểm, lấy trung bình rồi làm tròn đến 0,5 điểm. <a className="work-full-source" href={source} target="_blank" rel="noreferrer">Bảng quy đổi của Đại học Ngoại thương</a></p>
      </section>
    </>}
  </section>;
}
