import { ChartNoAxesCombined, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { completedFullExams, fullExamKey, type AccountAttempt, type FullExamSummary } from '../content/account';
import { skills } from '../content/types';
import TargetPicker, { type TargetProps } from './TargetPicker';
import { formatScore, skillNames } from './study';
import { compareVstepTarget, fullExamResult } from './vstep-score';
import './exam-progress.css';

const series = ['overall', ...skills] as const;
type Series = (typeof series)[number];
const seriesLabels: Record<Series, string> = { overall: 'Tổng điểm', ...skillNames };
const seriesColors: Record<Series, string> = { overall: '#086d5f', listening: '#215caa', reading: '#7449a4', writing: '#a24b1b', speaking: '#a23f66' };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const scoreTicks = [10, 8, 6, 4, 2, 0];
const scoreTop = (score: number) => `${100 - score * 10}%`;
const examNumber = (examId: number) => String(examId).padStart(2, '0');

function ScoreLine({ scores, selected, color }: { scores: number[]; selected: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const plot = canvas.parentElement!;
    const draw = () => {
      const { width, height } = plot.getBoundingClientRect();
      if (width < 2 || height < 2) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.scale(ratio, ratio);
      const points = scores.map((score, index) => ({
        x: scores.length === 1 ? width / 2 : 9 + index / (scores.length - 1) * (width - 18),
        y: 9 + (1 - score / 10) * (height - 18),
      }));
      context.strokeStyle = color;
      context.lineWidth = 2.5;
      context.lineJoin = 'round';
      context.beginPath();
      points.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
      context.stroke();
      points.forEach(({ x, y }, index) => {
        if (points.length > 24 && index !== selected) return;
        context.beginPath();
        context.arc(x, y, index === selected ? 5.5 : 3, 0, Math.PI * 2);
        context.fillStyle = index === selected ? color : '#fff';
        context.fill();
        context.strokeStyle = index === selected ? '#fff' : color;
        context.lineWidth = index === selected ? 2 : 1.5;
        context.stroke();
      });
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(plot);
    return () => observer.disconnect();
  }, [scores, selected, color]);

  return <canvas ref={ref} className="work-progress-line" aria-hidden="true" />;
}

type Props = TargetProps & { history: AccountAttempt[]; saved?: FullExamSummary[]; onOpen: (examId: number, id: string) => void };

export default function ExamProgress({ history, saved, target, targetDate, onTargetChange, onOpen }: Props) {
  const [active, setActive] = useState<Series>('overall');
  const [selected, setSelected] = useState('');
  const runs = completedFullExams(history, saved).reverse().flatMap((run) => {
    const result = fullExamResult(run.scores);
    return result ? [{ ...run, result }] : [];
  });
  const latest = runs.at(-1);
  const previous = runs.at(-2);
  const header = <header className="work-review-head">
    <div className="work-progress-heading"><span className="work-heading-icon"><ChartNoAxesCombined size={22} aria-hidden="true" /></span>
      <div><h2 id="exam-progress-title">Tiến độ thi trọn bộ</h2>{latest && <p className="work-muted">{runs.length} lần thi đã hoàn thành · Thang điểm 10</p>}</div>
    </div>
    <TargetPicker target={target} targetDate={targetDate} onTargetChange={onTargetChange} />
  </header>;
  if (!latest) return <section className="work-panel work-stack work-progress" aria-labelledby="exam-progress-title">{header}
    <p className="work-muted">Sau khi nộp đủ Nghe, Đọc, Viết và Nói trong một lần thi trọn bộ, bạn sẽ thấy điểm và khoảng cách đến mục tiêu ở đây.</p>
  </section>;

  const getScore = (run: typeof latest, key: Series) => key === 'overall' ? run.result.overall : run.result.parts[skills.indexOf(key)].score;
  const chosenIndex = runs.findIndex((run) => fullExamKey(run) === selected);
  const index = chosenIndex < 0 ? runs.length - 1 : chosenIndex;
  const chosen = runs[index];
  const comparison = compareVstepTarget(latest.result, target);
  const goal = active === 'overall' ? comparison.threshold : undefined;
  const reviews = new Set(completedFullExams(history).map(fullExamKey));
  const xLabels = runs.length === 1 ? [1] : runs.length <= 5 ? runs.map((_, i) => i + 1) : [1, Math.round(runs.length / 2), runs.length];

  return <section className="work-panel work-stack work-progress" aria-labelledby="exam-progress-title">
    {header}
    <div className="work-progress-overview" aria-live="polite">
      <div><span>Lần gần nhất</span><strong>{formatScore(latest.result.overall)}/10 <small>· {latest.result.band.label}</small></strong></div>
      <div><span>{target && comparison.threshold !== undefined ? `Mục tiêu ${target} · từ ${formatScore(comparison.threshold)}/10` : 'Mục tiêu VSTEP'}</span>
        <strong>{comparison.missing === undefined ? 'Chọn B1, B2 hoặc C1' : comparison.missing > 0 ? `Còn thiếu ${formatScore(comparison.missing)} điểm tổng` : `Đã đạt mục tiêu ${target}`}</strong>
      </div>
    </div>
    <div className="work-progress-series" role="group" aria-label="Chọn điểm trên biểu đồ">{series.map((key) => {
      const score = getScore(latest, key);
      const delta = previous ? score - getScore(previous, key) : undefined;
      return <button key={key} className="work-progress-series-button" type="button" aria-pressed={active === key} onClick={() => setActive(key)}>
        <span><i style={{ backgroundColor: seriesColors[key] }} aria-hidden="true" />{seriesLabels[key]}</span>
        <strong>{formatScore(score)}/10</strong>
        {delta !== undefined && <small className={delta > 0 ? 'work-progress-up' : delta < 0 ? 'work-progress-down' : undefined}>{delta === 0 ? 'Giữ nguyên' : `${delta > 0 ? 'Tăng' : 'Giảm'} ${formatScore(Math.abs(delta))}`}</small>}
      </button>;
    })}</div>
    <p className="work-muted work-progress-note">{previous ? 'Mức thay đổi so với lần thi trọn bộ liền trước.' : 'Hoàn thành thêm một lần thi để so sánh mức thay đổi.'}</p>
    <figure className="work-progress-chart">
      <figcaption><strong>Biểu đồ {active === 'overall' ? 'tổng điểm' : `điểm ${skillNames[active]}`}</strong>
        {goal !== undefined && <span className="work-progress-legend"><i aria-hidden="true" /> Mốc {target} ({formatScore(goal)}/10)</span>}
      </figcaption>
      <div className="work-progress-chart-body" aria-hidden="true"><div className="work-progress-y-axis">
        {scoreTicks.map((tick) => <span key={tick} style={{ top: scoreTop(tick) }}>{tick}</span>)}
      </div><div className="work-progress-plot">
        <div className="work-progress-rules">
          {scoreTicks.map((tick) => <i key={tick} style={{ top: scoreTop(tick) }} />)}
          {goal !== undefined && <i className="work-progress-goal" style={{ top: scoreTop(goal) }} />}
        </div>
        <ScoreLine scores={runs.map((run) => getScore(run, active))} selected={index} color={seriesColors[active]} />
      </div></div>
      <div className="work-progress-x-axis" aria-hidden="true">{xLabels.map((number) => <span key={number} style={{ left: runs.length === 1 ? '50%' : `${(number - 1) / (runs.length - 1) * 100}%` }}>{number}</span>)}</div>
    </figure>
    <div className="work-progress-detail">
      <label>Xem điểm theo lần thi
        <select className="work-input" value={fullExamKey(chosen)} onChange={(event) => setSelected(event.target.value)}>
          {runs.map((run, i) => <option key={fullExamKey(run)} value={fullExamKey(run)}>Lần {i + 1} · Đề {examNumber(run.examId)} · {dateFormat.format(new Date(run.date))}</option>)}
        </select>
      </label>
      <p aria-live="polite">Lần {index + 1} · {seriesLabels[active]} <strong>{formatScore(getScore(chosen, active))}/10</strong></p>
      {reviews.has(fullExamKey(chosen)) && <button className="work-button work-secondary" type="button" onClick={() => onOpen(chosen.examId, chosen.fullExamId)}>Xem bài thi <ChevronRight size={16} aria-hidden="true" /></button>}
    </div>
  </section>;
}
