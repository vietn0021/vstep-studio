import { AudioLines, Clock3, Square, Volume2, Waves } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { PronunciationReview } from '../content/types';
import { formatScore } from './study';
import './pronunciation-feedback.css';

type Props = { review: PronunciationReview; recording?: Blob };
type Playback = { key: string; stop: () => void; player?: HTMLAudioElement };

function seconds(value: number) {
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return `${minutes}:${remainder},${tenths % 10}`;
}

function localEnglishVoice(voices: SpeechSynthesisVoice[]) {
  const english = voices.filter(voice => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
  return english.find(voice => /^en[-_]us$/i.test(voice.lang))
    ?? english.find(voice => /^en[-_]gb$/i.test(voice.lang))
    ?? english.find(voice => voice.default)
    ?? english[0];
}

function validRange(start: number, end: number) {
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start;
}

export default function PronunciationFeedback({ review, recording }: Props) {
  const titleId = useId();
  const [playing, setPlaying] = useState<string>();
  const [error, setError] = useState('');
  const playback = useRef<Playback | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  useEffect(() => {
    if (canSpeak) window.speechSynthesis.getVoices();
    return () => {
      const active = playback.current;
      playback.current = null;
      active?.stop();
    };
  }, [canSpeak]);

  useEffect(() => {
    if (!recording) return;
    const url = URL.createObjectURL(recording);
    const player = new Audio();
    player.preload = 'metadata';
    player.src = url;
    audio.current = player;
    return () => {
      const active = playback.current;
      if (active?.player === player) {
        playback.current = null;
        active.stop();
        setPlaying(undefined);
      }
      player.removeAttribute('src');
      player.load();
      audio.current = null;
      URL.revokeObjectURL(url);
    };
  }, [recording]);

  function begin(key: string) {
    const current = playback.current;
    playback.current = null;
    current?.stop();
    setPlaying(undefined);
    setError('');
    return current?.key !== key;
  }

  function finish(session: Playback, message = '') {
    if (playback.current !== session) return;
    playback.current = null;
    session.stop();
    setPlaying(undefined);
    setError(message);
  }

  function speak(text: string, key: string, rate: number) {
    if (!canSpeak || !begin(key)) return;
    const synth = window.speechSynthesis;
    const voice = localEnglishVoice(synth.getVoices());
    if (!voice) {
      setError('Thiết bị chưa có giọng đọc tiếng Anh ngoại tuyến. Thêm giọng tiếng Anh trong cài đặt thiết bị rồi thử lại.');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang.replaceAll('_', '-');
    utterance.voice = voice;
    utterance.rate = rate;
    const session: Playback = {
      key,
      stop: () => {
        utterance.onend = null;
        utterance.onerror = null;
        synth.cancel();
      },
    };
    function speakFinished(message?: string) {
      // The browser already finished this utterance, so leave its queue alone.
      session.stop = () => {};
      finish(session, message);
    }
    utterance.onend = () => speakFinished();
    utterance.onerror = ({ error }) => speakFinished(error === 'canceled' || error === 'interrupted' ? '' : 'Không phát được giọng đọc mẫu. Bạn có thể thử lại.');
    synth.cancel();
    playback.current = session;
    setPlaying(key);
    try {
      synth.speak(utterance);
    } catch {
      speakFinished('Không phát được giọng đọc mẫu. Bạn có thể thử lại.');
    }
  }

  function playExcerpt(start: number, end: number, key: string) {
    const player = audio.current;
    if (!player || !validRange(start, end) || !begin(key)) return;
    const clipStart = Math.max(0, start - 0.12);
    const clipEnd = end + 0.14;
    let frame = 0;
    const onEnd = () => finish(session);
    const onError = () => finish(session, 'Không phát được đoạn ghi âm này.');
    const onTime = () => { if (player.currentTime >= clipEnd) onEnd(); };
    const session: Playback = {
      key,
      player,
      stop: () => {
        window.cancelAnimationFrame(frame);
        player.removeEventListener('timeupdate', onTime);
        player.removeEventListener('ended', onEnd);
        player.removeEventListener('error', onError);
        player.pause();
      },
    };
    function watchTime() {
      onTime();
      if (playback.current === session) frame = window.requestAnimationFrame(watchTime);
    }
    player.addEventListener('timeupdate', onTime);
    player.addEventListener('ended', onEnd);
    player.addEventListener('error', onError);
    playback.current = session;
    setPlaying(key);
    try {
      player.currentTime = clipStart;
      void player.play().then(watchTime, onError);
    } catch {
      onError();
    }
  }

  function listenBack(start: number, end: number, key: string, context: string) {
    if (!recording || !validRange(start, end)) return null;
    const active = playing === key;
    const label = active ? 'Dừng bản ghi' : 'Nghe đoạn của bạn';
    const Icon = active ? Square : Volume2;
    return <button className="work-button work-secondary" type="button" aria-label={`${label} ${context}`} onClick={() => playExcerpt(start, end, key)}><Icon size={16} aria-hidden="true" /> {label}</button>;
  }

  return <section className="work-pronunciation" aria-labelledby={titleId}>
    <div className="work-pronunciation-header">
      <div className="work-heading-icon"><AudioLines size={21} aria-hidden="true" /></div>
      <div><h3 id={titleId}>Phát âm và ngữ điệu</h3><p className="work-muted">Điểm luyện tập ước tính từ bản ghi, đã đối chiếu {review.checked} từ.</p></div>
    </div>
    <dl className="work-pronunciation-scores">
      <div><dt>Phát âm</dt><dd><strong>{formatScore(review.score)}</strong> / 10</dd></div>
      {review.intonation && <div><dt>Ngữ điệu</dt><dd><strong>{formatScore(review.intonation.score)}</strong> / 10</dd></div>}
    </dl>
    {review.coverage && validRange(review.coverage.start, review.coverage.end) && <p className="work-muted">Đoạn được phân tích từ {seconds(review.coverage.start)} đến {seconds(review.coverage.end)}.</p>}
    <div className="work-pronunciation-words">
      <h4>Từ cần luyện</h4>
      {review.words.length > 0 && canSpeak && <p className="work-muted">Mẫu dùng giọng tiếng Anh trên thiết bị, ưu tiên Anh-Mỹ.</p>}
      {review.words.length > 0 && !canSpeak && <p className="work-muted">Trình duyệt này chưa hỗ trợ phát giọng đọc mẫu.</p>}
      {error && <p className="work-error" role="alert">{error}</p>}
      {review.words.length ? <ul className="work-pronunciation-list" role="list">{review.words.map((item, index) => {
        const key = `word-${index}`;
        const timestamp = validRange(item.start, item.end) ? <span className="work-pronunciation-time"><Clock3 size={14} aria-hidden="true" /> {seconds(item.start)} – {seconds(item.end)}</span> : null;
        return <li className="work-pronunciation-word" key={`${item.start}-${item.word}-${index}`}>
          <div className="work-pronunciation-word-head"><strong lang="en">{item.word}</strong>{timestamp}<span className="work-pronunciation-word-score" aria-label={`Điểm từ ${formatScore(item.score)} trên 10`}>{formatScore(item.score)}/10</span></div>
          {(item.expected || item.heard || item.stress) && <dl className="work-pronunciation-phonemes">
            {item.expected && <div><dt>Âm mục tiêu</dt><dd>{item.expected}</dd></div>}
            {item.heard && <div><dt>Âm nhận diện</dt><dd>{item.heard}</dd></div>}
            {item.stress && <div><dt>Trọng âm</dt><dd>{item.stress}</dd></div>}
          </dl>}
          {(canSpeak || recording) && <div className="work-actions">
            {canSpeak && [1, 0.72].map(rate => {
              const sample = `${key}-${rate}`;
              const active = playing === sample;
              const label = active ? 'Dừng mẫu' : rate === 1 ? 'Nghe mẫu' : 'Nghe chậm';
              const Icon = active ? Square : Volume2;
              return <button className={`work-button${rate === 1 ? '' : ' work-secondary'}`} type="button" key={rate} aria-label={`${label}: ${item.word}`} onClick={() => speak(item.word, sample, rate)}><Icon size={16} aria-hidden="true" /> {label}</button>;
            })}
            {listenBack(item.start, item.end, `${key}-recording`, `ở từ ${item.word}`)}
          </div>}
        </li>;
      })}</ul> : <p className="work-muted">Chưa có từ nào được đánh dấu trong đoạn đã phân tích.</p>}
    </div>
    {review.intonation && <div className="work-pronunciation-intonation">
      <h4><Waves size={18} aria-hidden="true" /> Cách luyện ngữ điệu</h4>
      <p className="work-muted">Biên độ cao độ ước tính {formatScore(review.intonation.range)} bán âm.</p>
      {review.intonation.advice.length > 0 && <ul className="work-pronunciation-advice">{review.intonation.advice.map((tip, index) => <li key={`${index}-${tip}`}>{tip}</li>)}</ul>}
      {review.intonation.moments.length > 0 && <ul className="work-pronunciation-list" role="list">{review.intonation.moments.map(({ start, end, tip }, index) => <li className="work-pronunciation-moment" key={`${start}-${end}-${index}`}>
        {validRange(start, end) && <span className="work-pronunciation-time"><Clock3 size={14} aria-hidden="true" /> {seconds(start)} – {seconds(end)}</span>}
        <p>{tip}</p>
        {listenBack(start, end, `moment-${index}`, `từ ${seconds(start)}`)}
      </li>)}</ul>}
    </div>}
  </section>;
}
