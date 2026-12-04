import { ArrowDown, AudioLines, CircleCheck, Headphones, Play, RefreshCw } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { listeningAnnouncementPath } from '../content/listening-announcements';
import './exam-listening.css';

type Props = {
  clips: { source: string; firstQuestion: number; lastQuestion: number }[];
  part: number;
  completed?: boolean;
  interrupted?: boolean;
  onComplete: () => void;
  onStarted?: () => void;
  onQuestionJump: (question: number) => void;
};

type Track = 'announcement' | 'recording';
type Position =
  | { phase: 'ready' | 'complete'; index: number }
  | { phase: 'loading' | 'playing' | 'blocked' | 'failed'; index: number; track: Track }
  | { phase: 'reading'; index: number; seconds: number };

export default function ExamListeningPlayer({ clips, part, completed, interrupted, onComplete, onStarted, onQuestionJump }: Props) {
  const titleId = useId();
  const [position, setPosition] = useState<Position>({ phase: 'ready', index: 0 });
  const current = useRef<Position>(position);
  const audio = useRef<HTMLAudioElement>(null);
  const readingTimer = useRef<number | undefined>(undefined);
  const attempt = useRef(0);
  const readingTime = part === 1 ? 4 : 10;
  const total = clips.length;

  function show(next: Position) {
    current.current = next;
    setPosition(next);
  }

  useEffect(() => {
    const player = audio.current;
    return () => {
      attempt.current++;
      window.clearInterval(readingTimer.current);
      player?.pause();
      if (player?.hasAttribute('src')) {
        player.removeAttribute('src');
        player.load();
      }
    };
  }, []);

  function handleFailure(index: number, track: Track) {
    if (track === 'announcement') void play(index, 'recording', true);
    else show({ phase: 'failed', index, track });
  }

  async function play(index: number, track: Track, loadSource: boolean) {
    const player = audio.current;
    const clip = clips[index];
    const announcement = track === 'announcement' && clip ? listeningAnnouncementPath(clip.firstQuestion, clip.lastQuestion) : undefined;
    const source = announcement ?? clip?.source;
    const resolvedTrack = announcement ? 'announcement' : 'recording';
    if (!player || !source) {
      show({ phase: 'failed', index, track: resolvedTrack });
      return;
    }

    const request = ++attempt.current;
    show({ phase: 'loading', index, track: resolvedTrack });
    try {
      if (loadSource) {
        player.src = source;
        player.load();
      }
      await player.play();
    } catch (cause) {
      if (attempt.current !== request || current.current.phase !== 'loading') return;
      const blocked = cause instanceof DOMException && cause.name === 'NotAllowedError';
      if (blocked) show({ phase: 'blocked', index, track: resolvedTrack });
      else handleFailure(index, resolvedTrack);
    }
  }

  function start() {
    if (current.current.phase !== 'ready') return;
    void play(0, 'announcement', true);
    onStarted?.();
  }

  function retry() {
    const state = current.current;
    if (state.phase === 'blocked' || state.phase === 'failed') void play(state.index, state.track, state.phase === 'failed');
  }

  function advance() {
    const state = current.current;
    if (state.phase !== 'playing' || !audio.current?.ended) return;
    if (state.track === 'announcement') {
      void play(state.index, 'recording', true);
      return;
    }
    const index = state.index + 1;
    if (index === total) {
      show({ phase: 'complete', index });
      onComplete();
      return;
    }

    show({ phase: 'reading', index, seconds: readingTime });
    const resumesAt = Date.now() + readingTime * 1_000;
    readingTimer.current = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((resumesAt - Date.now()) / 1_000));
      if (!seconds) {
        window.clearInterval(readingTimer.current);
        void play(index, 'announcement', true);
      } else if (current.current.phase === 'reading' && seconds !== current.current.seconds) {
        show({ phase: 'reading', index, seconds });
      }
    }, 250);
  }

  function handlePlaying() {
    const state = current.current;
    if (state.phase === 'loading') show({ ...state, phase: 'playing' });
  }

  function handlePause() {
    const state = current.current;
    const player = audio.current;
    if (state.phase === 'playing' && player?.paused && !player.ended && !player.error) {
      show({ ...state, phase: 'blocked' });
    }
  }

  function handleError() {
    const state = current.current;
    if ((state.phase === 'loading' || state.phase === 'playing' || state.phase === 'blocked') && audio.current?.error) {
      handleFailure(state.index, state.track);
    }
  }

  const displayed: Position = completed ? { phase: 'complete', index: total } : position;
  const { phase, index } = displayed;
  const announcing = 'track' in displayed && displayed.track === 'announcement';
  const currentClip = phase !== 'ready' && phase !== 'complete' ? clips[index] : undefined;
  const questionRange = currentClip && (currentClip.firstQuestion === currentClip.lastQuestion
    ? currentClip.firstQuestion : `${currentClip.firstQuestion}–${currentClip.lastQuestion}`);
  const clipLabel = currentClip ? `đoạn ${index + 1}/${total} · câu ${questionRange}` : '';
  const message = {
    ready: 'Đọc trước câu hỏi rồi bấm bắt đầu. Mỗi đoạn có lời dẫn tiếng Anh và chỉ phát một lần.',
    loading: <>Đang tải {announcing && 'lời dẫn cho '}<strong>{clipLabel}</strong>…</>,
    playing: <>Đang phát {announcing && 'lời dẫn cho '}<strong>{clipLabel}</strong></>,
    reading: <>Sắp phát <strong>{clipLabel}</strong></>,
    complete: interrupted ? 'Phần nghe đã được mở trước khi rời bài. Bạn có thể tiếp tục với phần kế tiếp.' : 'Đã phát hết các đoạn trong phần này.',
    blocked: <>Bấm tiếp tục để nghe <strong>{clipLabel}</strong>.</>,
    failed: <>Gặp lỗi khi phát <strong>{clipLabel}</strong>.</>,
  }[phase];
  const Icon = phase === 'complete' ? CircleCheck : phase === 'playing' ? AudioLines : Headphones;

  return <section className="work-exam-listening" data-active={Boolean(currentClip)} aria-labelledby={titleId}>
    <audio ref={audio} hidden preload="none" onPlaying={handlePlaying} onEnded={advance} onPause={handlePause} onError={handleError} />
    <div className="work-exam-listening-icon"><Icon size={23} aria-hidden="true" /></div>
    <div className="work-exam-listening-details">
      <h2 id={titleId}>Phần {part} · Nghe thi thử</h2>
      {total === 0 && <p className="work-muted" role="status">Chưa có âm thanh cho phần này.</p>}
      {total > 0 && <>
        <p role={phase === 'blocked' || phase === 'failed' ? 'alert' : 'status'}>{message}</p>
        {phase === 'reading' && position.phase === 'reading' && <span className="work-exam-listening-countdown" role="timer" aria-live="off">Bắt đầu sau {position.seconds} giây</span>}
        <progress aria-label={`Tiến độ nghe phần ${part}`} value={index} max={total} />
      </>}
    </div>
    {currentClip && <button className="work-button work-secondary work-exam-listening-jump" type="button" onClick={() => onQuestionJump(currentClip.firstQuestion)}>
      Tới câu {currentClip.firstQuestion} <ArrowDown size={16} aria-hidden="true" />
    </button>}
    {total > 0 && phase === 'ready' && <button className="work-button" type="button" onClick={start}><Play size={17} aria-hidden="true" /> Bắt đầu phần {part}</button>}
    {(phase === 'blocked' || phase === 'failed') && <button className="work-button work-secondary" type="button" onClick={retry}>{phase === 'failed' ? <RefreshCw size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{phase === 'failed' ? 'Thử tải lại đoạn' : 'Tiếp tục phát'}</button>}
  </section>;
}
