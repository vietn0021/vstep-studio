import { Target } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { VstepGoal } from '../content/account';
import { calendarDate, calendarDay, vietnamDay } from '../content/calendar';
import { isVstepTarget, vstepTargets, type VstepTarget } from '../content/types';
import { formatScore } from './study';

export type TargetProps = VstepGoal & { onTargetChange?: (target: VstepTarget | null | undefined, targetDate?: string | null, dailyStudyMinutes?: number) => Promise<void> };

const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });

export default function TargetPicker({ target, targetDate, onTargetChange }: TargetProps) {
  const id = useId();
  const [today, setToday] = useState(() => vietnamDay(Date.now()));
  const [draftDate, setDraftDate] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const date = draftDate ?? targetDate ?? '';
  const targetDay = targetDate ? calendarDay(targetDate) : undefined;
  const daysLeft = targetDay === undefined ? undefined : targetDay - today;
  const disabled = !onTargetChange || saving;

  useEffect(() => {
    const timer = window.setInterval(() => setToday(vietnamDay(Date.now())), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function save(nextTarget: VstepTarget | null, nextDate?: string | null) {
    if (!onTargetChange || saving) return;
    setError('');
    setSaving(true);
    try {
      await onTargetChange(nextTarget, nextDate);
      if (!nextTarget || nextDate !== undefined) setDraftDate(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa lưu được mục tiêu.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="work-target-picker">
    <div className="work-target-fields">
      <label htmlFor={id}><Target size={17} aria-hidden="true" /> Mục tiêu VSTEP</label>
      <select className="work-input" id={id} disabled={disabled} value={target ?? ''} onChange={(event) => {
        const value = event.target.value;
        void save(isVstepTarget(value) ? value : null);
      }}>
        <option value="">Chọn B1, B2 hoặc C1</option>
        {Object.entries(vstepTargets).map(([label, score]) => <option key={label} value={label}>{label} · từ {formatScore(score)}/10</option>)}
      </select>
    </div>
    {target && <form className="work-target-fields" onSubmit={(event) => {
      event.preventDefault();
      void save(target, date || null);
    }}>
      <label htmlFor={`${id}-date`}>Ngày mục tiêu</label>
      <input className="work-input" id={`${id}-date`} type="date" min={calendarDate(today).toISOString().slice(0, 10)} max="9999-12-31"
        value={date} disabled={disabled} onChange={(event) => setDraftDate(event.target.value)} />
      <button type="submit" className="work-button work-secondary" disabled={disabled || date === (targetDate ?? '')}>Lưu ngày</button>
      {targetDate && <button type="button" className="work-button work-secondary" disabled={disabled} onClick={() => void save(target, null)}>Bỏ ngày</button>}
    </form>}
    {target && targetDay !== undefined && daysLeft !== undefined && <p className="work-target-date" role="status">
      {daysLeft > 0 ? `Còn ${daysLeft} ngày` : daysLeft === 0 ? 'Hạn mục tiêu là hôm nay' : 'Hạn mục tiêu đã qua'} · <time dateTime={targetDate}>{dateFormat.format(calendarDate(targetDay))}</time>
    </p>}
    {saving && <span className="work-muted" role="status">Đang lưu…</span>}
    {error && <p className="work-error" role="alert">{error}</p>}
  </div>;
}
