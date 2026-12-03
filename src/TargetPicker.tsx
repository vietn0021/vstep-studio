import { Target } from 'lucide-react';
import { useId, useState } from 'react';
import { isVstepTarget, vstepTargets, type VstepTarget } from '../content/types';
import { formatScore } from './study';

export type TargetProps = { target?: VstepTarget; onTargetChange?: (target: VstepTarget | null) => Promise<void> };

export default function TargetPicker({ target, onTargetChange }: TargetProps) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function select(value: string) {
    if (!onTargetChange || (value && !isVstepTarget(value))) return;
    setError('');
    setSaving(true);
    try {
      await onTargetChange(isVstepTarget(value) ? value : null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa lưu được mục tiêu.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="work-target-picker">
    <label htmlFor={id}><Target size={17} aria-hidden="true" /> Mục tiêu VSTEP</label>
    <select className="work-input" id={id} disabled={!onTargetChange || saving} value={target ?? ''} onChange={(event) => void select(event.target.value)}>
      <option value="">Chọn B1, B2 hoặc C1</option>
      {Object.entries(vstepTargets).map(([label, score]) => <option key={label} value={label}>{label} · từ {formatScore(score)}/10</option>)}
    </select>
    {saving && <span className="work-muted" role="status">Đang lưu…</span>}
    {error && <p className="work-error" role="alert">{error}</p>}
  </div>;
}
