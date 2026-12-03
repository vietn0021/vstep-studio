import { AudioLines, Download, FileAudio, Mic, ScanLine, Square, TextCursorInput } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PronunciationReview } from '../content/types';
import { analyzePronunciation } from './pronunciation';
import { decodeSpeechAudio, maxSpeechFileSize, measureSpeech, type SpeechAnalysis, type SpeechProgress, type SpeechUpdate, type SpeechWordTiming } from './speech';

type SpeechEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string;
  continuous: boolean;
  processLocally: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionOptions = { langs: string[]; processLocally: true; quality: 'dictation' };
type RecognitionConstructor = {
  new (): Recognition;
  prototype: Recognition;
  available?: (options: RecognitionOptions) => Promise<'unavailable' | 'available' | 'downloadable' | 'downloading'>;
  install?: (options: RecognitionOptions) => Promise<boolean>;
};
type Status = 'idle' | 'permission' | 'recording' | 'stopping' | 'analyzing' | 'pronouncing' | 'dictation-setup' | 'dictating';
type Props = {
  blob?: Blob;
  reference: string;
  captureClosed?: boolean;
  pronunciation?: PronunciationReview;
  onRecord: (blob: Blob) => void;
  onTranscribe: (text: string) => void;
  onAnalysis: (result: SpeechAnalysis) => void;
  onPronunciation: (review: PronunciationReview, speech: Omit<SpeechAnalysis, 'transcript' | 'timings'>) => void;
  onPronunciationBusy: (busy: boolean) => void;
};

const speechWindow = window as Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
let whisperWorker: Worker | undefined;
const wordTimings = new WeakMap<Blob, SpeechWordTiming[]>();

function runWhisper(samples: Float32Array<ArrayBuffer>, onProgress: (value: SpeechProgress) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = whisperWorker ??= new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<SpeechAnalysis>((resolve, reject) => {
    function cleanup() {
      signal.removeEventListener('abort', cancel);
      worker.onmessage = null;
      worker.onerror = null;
    }

    function stopWorker() {
      cleanup();
      worker.terminate();
      whisperWorker = undefined;
    }

    function cancel() {
      stopWorker();
      reject(new DOMException('Đã dừng phân tích.', 'AbortError'));
    }

    signal.addEventListener('abort', cancel, { once: true });
    worker.onerror = () => {
      stopWorker();
      reject(new Error('Không khởi động được Whisper trên trình duyệt này. Bạn có thể tự nhập bản chép.'));
    };
    worker.onmessage = ({ data }: MessageEvent<SpeechUpdate>) => {
      if (data.phase === 'done') {
        cleanup();
        resolve(data.result);
      } else if (data.phase === 'error') {
        cleanup();
        reject(new Error(data.message));
      } else {
        onProgress(data);
      }
    };
    try {
      worker.postMessage(samples, [samples.buffer]);
    } catch (error) {
      stopWorker();
      reject(error);
    }
  });
}

function fileName(blob: Blob) {
  if (blob instanceof File) return blob.name;
  if (blob.type.includes('mp4')) return 'bai-noi.m4a';
  if (blob.type.includes('ogg')) return 'bai-noi.ogg';
  return 'bai-noi.webm';
}

export default function Recorder({ blob, reference, captureClosed = false, pronunciation, onRecord, onTranscribe, onAnalysis, onPronunciation, onPronunciationBusy }: Props) {
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const analysisRun = useRef<AbortController | null>(null);
  const pronunciationRun = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const closed = useRef(captureClosed);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState<SpeechProgress>();
  const [pronunciationProgress, setPronunciationProgress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [clip, setClip] = useState<{ blob: Blob; url: string }>();
  const [analysis, setAnalysis] = useState<{ blob: Blob; result: SpeechAnalysis }>();
  const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  const supportsLocalSpeech = SpeechRecognition?.available && 'processLocally' in SpeechRecognition.prototype;
  const ready = status === 'idle';
  const result = blob && analysis?.blob === blob ? analysis.result : undefined;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      analysisRun.current?.abort();
      pronunciationRun.current?.abort();
      if (pronunciationRun.current) onPronunciationBusy(false);
      recognition.current?.abort();
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, [onPronunciationBusy]);

  useEffect(() => {
    closed.current = captureClosed;
    if (!captureClosed) return;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    recognition.current?.stop();
  }, [captureClosed]);

  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setClip({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  function resetFeedback() {
    setError('');
    setNotice('');
  }

  async function record() {
    resetFeedback();
    player.current?.pause();
    setStatus('permission');
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!mounted.current || closed.current) {
        input.getTracks().forEach(track => track.stop());
        if (mounted.current) setStatus('idle');
        return;
      }
      stream.current = input;
      const next = new MediaRecorder(input);
      const chunks: Blob[] = [];
      next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      next.onstop = () => {
        input.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        setStatus('idle');
        if (chunks.length) onRecord(new Blob(chunks, { type: next.mimeType }));
        else setError('Bản ghi chưa có âm thanh. Hãy thử ghi lại.');
      };
      next.onerror = () => {
        if (next.state !== 'inactive') next.stop();
        if (mounted.current) setError('Ghi âm bị gián đoạn. Hãy thử lại.');
      };
      recorder.current = next;
      next.start();
      setStatus('recording');
    } catch {
      stream.current?.getTracks().forEach(track => track.stop());
      if (!mounted.current) return;
      setError('Không mở được micrô. Kiểm tra quyền truy cập hoặc chọn tệp âm thanh có sẵn.');
      setStatus('idle');
    }
  }

  function stopRecording() {
    if (recorder.current?.state !== 'recording') return;
    setStatus('stopping');
    recorder.current.stop();
  }

  function chooseFile(file?: File) {
    if (!file || captureClosed) return;
    resetFeedback();
    if (!file.size || file.size > maxSpeechFileSize) {
      setError('Chọn tệp âm thanh có dữ liệu và không quá 64 MB.');
      return;
    }
    onRecord(file);
  }

  async function analyze() {
    if (!blob || analysisRun.current) return;
    resetFeedback();
    setStatus('analyzing');
    setProgress(undefined);
    const run = new AbortController();
    analysisRun.current = run;
    try {
      const samples = await decodeSpeechAudio(blob);
      const result = await runWhisper(samples, setProgress, run.signal);
      if (run.signal.aborted) return;
      if (result.timings) wordTimings.set(blob, result.timings);
      else wordTimings.delete(blob);
      setAnalysis({ blob, result });
      onAnalysis(result);
    } catch (error) {
      if (!run.signal.aborted) setError(error instanceof Error ? error.message : 'Không phân tích được bản ghi.');
    } finally {
      if (analysisRun.current === run) {
        analysisRun.current = null;
        if (mounted.current) setStatus('idle');
      }
    }
  }

  async function pronounce() {
    if (!blob || !reference.trim() || analysisRun.current || pronunciationRun.current) return;
    resetFeedback();
    setStatus('pronouncing');
    onPronunciationBusy(true);
    setPronunciationProgress('Đang đọc bản ghi…');
    player.current?.pause();
    const run = new AbortController();
    pronunciationRun.current = run;
    try {
      const samples = await decodeSpeechAudio(blob);
      run.signal.throwIfAborted();
      const metrics = measureSpeech(samples);
      const review = await analyzePronunciation(samples, reference.trim(), setPronunciationProgress, run.signal, wordTimings.get(blob));
      if (!run.signal.aborted) onPronunciation(review, metrics);
    } catch (failure) {
      if (!run.signal.aborted && mounted.current) setError(failure instanceof Error ? failure.message : 'Chưa chấm được phát âm. Hãy thử lại.');
    } finally {
      if (pronunciationRun.current === run) {
        pronunciationRun.current = null;
        if (mounted.current) {
          setStatus('idle');
          onPronunciationBusy(false);
        }
      }
    }
  }

  async function dictate() {
    if (!SpeechRecognition?.available || !supportsLocalSpeech) return;
    resetFeedback();
    player.current?.pause();
    setStatus('dictation-setup');
    const options: RecognitionOptions = { langs: ['en-US'], processLocally: true, quality: 'dictation' };
    try {
      const availability = await SpeechRecognition.available(options);
      if (!mounted.current || closed.current) {
        if (mounted.current) setStatus('idle');
        return;
      }
      if (availability !== 'available') {
        if (availability === 'unavailable' || !SpeechRecognition.install) throw new Error('Trình duyệt chưa hỗ trợ chép lời tiếng Anh cục bộ. Bạn có thể tự nhập bản chép.');
        setNotice('Đang cài gói tiếng Anh cho chép lời trực tiếp…');
        const installed = await SpeechRecognition.install(options);
        if (!mounted.current) return;
        if (!installed) throw new Error('Không cài được gói tiếng Anh. Bạn có thể tự nhập bản chép.');
        setNotice('Đã cài gói tiếng Anh. Nhấn chép lời trực tiếp để bắt đầu.');
        setStatus('idle');
        return;
      }
      const next = new SpeechRecognition();
      next.lang = 'en-US';
      next.continuous = true;
      next.processLocally = true;
      next.onresult = (event) => {
        if (!mounted.current) return;
        setAnalysis(undefined);
        onTranscribe(Array.from(event.results, result => result[0].transcript).join(' ').trim());
      };
      next.onerror = () => { if (mounted.current) setError('Trình duyệt chưa chép được lời nói. Bạn có thể tự nhập bản chép.'); };
      next.onend = () => { if (mounted.current) setStatus('idle'); };
      next.start();
      recognition.current = next;
      setStatus('dictating');
    } catch (error) {
      if (!mounted.current) return;
      setNotice('');
      setError(error instanceof Error ? error.message : 'Không bắt đầu được chép lời trực tiếp.');
      setStatus('idle');
    }
  }

  return <div className="work-recorder">
    <div className="work-actions">
      {status === 'recording' ? <button type="button" className="work-button" onClick={stopRecording}><Square size={16} /> Dừng ghi âm</button> : <button type="button" className="work-button work-secondary" disabled={captureClosed || !ready || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined'} onClick={record}><Mic size={18} /> {status === 'permission' ? 'Đang mở micrô…' : 'Ghi âm'}</button>}
      <button type="button" className="work-button work-secondary" disabled={captureClosed || !ready} onClick={() => fileInput.current?.click()}><FileAudio size={18} /> Chọn tệp âm thanh</button>
      <input ref={fileInput} type="file" accept="audio/*,.webm,.ogg,.m4a,.mp3,.wav,.flac" hidden onChange={event => { chooseFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      {status === 'dictating' ? <button type="button" className="work-button" onClick={() => recognition.current?.stop()}><Square size={16} /> Dừng chép lời</button> : supportsLocalSpeech && <button type="button" className="work-button work-secondary" disabled={captureClosed || !ready} onClick={dictate}><TextCursorInput size={18} /> Chép lời trực tiếp</button>}
    </div>
    <p className="work-muted">Dùng Whisper để chép tiếng Anh và đo nhịp nói. Lần đầu cần tải mô hình về trình duyệt. Âm thanh được xử lý trên thiết bị. Bạn cũng có thể tự nhập bản chép.</p>
    {blob && clip?.blob === blob && <>
      <p className="work-muted">{blob instanceof File ? `Tệp đã chọn: ${blob.name}` : 'Bản ghi từ micrô'}</p>
      <div className="work-actions"><audio ref={player} controls src={clip.url} aria-label="Nghe lại bản ghi" /><a className="work-button work-secondary" href={clip.url} download={fileName(blob)}><Download size={17} /> Tải tệp âm thanh</a></div>
      <div className="work-actions">
        <button type="button" className={reference.trim() ? 'work-button work-secondary' : 'work-button'} disabled={!ready} onClick={analyze}><AudioLines size={18} /> Chép lời và phân tích bản ghi</button>
        <button type="button" className="work-button" disabled={!ready || !reference.trim()} onClick={pronounce}><ScanLine size={18} /> Chấm phát âm và ngữ điệu</button>
        {(status === 'analyzing' || status === 'pronouncing') && <button type="button" className="work-button work-secondary" onClick={() => { analysisRun.current?.abort(); pronunciationRun.current?.abort(); }}><Square size={16} /> Dừng phân tích</button>}
      </div>
      <p className="work-muted">Kiểm tra bản chép ở dưới cho khớp lời bạn đã nói, rồi chấm phát âm. Lần đầu dùng sẽ tải thêm mô hình chấm âm.</p>
    </>}
    {status === 'analyzing' && <div role="status">
      {progress?.phase === 'loading' ? <><p>Đang tải và khởi tạo mô hình Whisper…</p><progress max={100} value={progress.percent} aria-label="Tiến độ tải mô hình Whisper" /></> : <p>{progress?.phase === 'transcribing' ? 'Đang chép lời từ bản ghi…' : 'Đang đọc và phân tích âm thanh…'}</p>}
    </div>}
    {status === 'pronouncing' && <p role="status">{pronunciationProgress}</p>}
    {pronunciation && <p className="work-message" role="status">Đã đối chiếu {pronunciation.checked} từ với bản ghi. Nộp bài để xem điểm và nghe mẫu các từ cần luyện.</p>}
    {result && <p role="status">Đã phân tích bản ghi · {numberFormat.format(result.duration)} giây · {numberFormat.format(result.voiced)} giây có tiếng nói ước tính · {result.pauses} khoảng ngừng từ 0,5 giây</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="work-error" role="alert">{error}</p>}
  </div>;
}
