import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReviewMessage, ReviewSignal } from './semantic.worker';

type Phase = 'idle' | 'loading' | 'analyzing' | 'done' | 'error';

export default function SemanticReview({ response, cues }: { response: string; cues: string[] }) {
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>('idle');
  const [items, setItems] = useState<ReviewSignal[]>([]);

  function stop() {
    window.clearTimeout(timeout.current);
    worker.current?.terminate();
    worker.current = null;
  }

  useEffect(() => stop, []);

  function analyze() {
    setPhase('loading');
    try {
      const next = new Worker(new URL('./semantic.worker.ts', import.meta.url), { type: 'module' });
      worker.current = next;
      next.onerror = () => { setPhase('error'); stop(); };
      next.onmessage = ({ data }: MessageEvent<ReviewMessage>) => {
        setPhase(data.type);
        if (data.type === 'done') {
          setItems(data.items);
          stop();
        } else if (data.type === 'error') stop();
      };
      timeout.current = window.setTimeout(() => { setPhase('error'); stop(); }, 90_000);
      next.postMessage({ response, cues });
    } catch {
      setPhase('error');
      stop();
    }
  }

  const busy = phase === 'loading' || phase === 'analyzing';
  return <section className="work-semantic" aria-label="Đối chiếu yêu cầu bằng AI">
    <header className="work-review-head"><h3><Sparkles size={17} /> Đối chiếu ý bằng AI</h3>
      {phase !== 'done' && <button type="button" className="work-button work-secondary" disabled={busy} onClick={analyze}>{phase === 'error' ? 'Thử lại' : 'Phân tích bằng AI'}</button>}
    </header>
    <p className="work-muted">Mô hình chạy trong trình duyệt và tìm đoạn bài làm có nghĩa gần với từng yêu cầu.</p>
    {busy && <p role="status">{phase === 'loading' ? 'Đang tải mô hình AI. Lần đầu có thể mất một lúc.' : 'Đang đối chiếu ý trong bài…'}</p>}
    {phase === 'error' && <p className="work-error" role="alert">Trình duyệt chưa tải được mô hình. Hãy kiểm tra kết nối hoặc dùng phần sửa lỗi bên trên.</p>}
    {phase === 'done' && <ul className="work-semantic-list">{items.map(({ cue, excerpt }) => <li key={cue}>
      <h4 lang="en">{cue}</h4>
      {excerpt ? <><blockquote lang="en">{excerpt}</blockquote><p>Đoạn gần nhất. Kiểm tra câu này đã trả lời trực tiếp ý trên và có đủ ví dụ chưa.</p></> : <p>Chưa tìm thấy đoạn tương ứng. Thêm một câu trả lời trực tiếp, rồi giải thích bằng lý do hoặc ví dụ.</p>}
    </li>)}</ul>}
  </section>;
}
