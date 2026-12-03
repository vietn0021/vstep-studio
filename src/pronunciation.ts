import type { PronunciationReview } from '../content/types';
import { maxSpeechSeconds, maxUntimedPronunciationSeconds, type SpeechWordTiming } from './speech';

export const maxPronunciationSeconds = maxUntimedPronunciationSeconds;
const sampleRate = 16_000;

export type PronunciationRequest = { samples: Float32Array; reference: string; timings?: readonly SpeechWordTiming[] };
export type PronunciationUpdate =
  | { kind: 'progress' | 'error'; message: string }
  | { kind: 'done'; review: PronunciationReview };

export function analyzePronunciation(
  samples: Float32Array,
  reference: string,
  onProgress?: (message: string) => void,
  signal?: AbortSignal,
  timings?: readonly SpeechWordTiming[],
): Promise<PronunciationReview> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    if (samples.length > maxSpeechSeconds * sampleRate) throw new Error('Bản ghi vượt quá 6 phút.');
    if (samples.length > maxPronunciationSeconds * sampleRate && !timings?.length) {
      throw new Error(`Với bản ghi dài hơn ${maxPronunciationSeconds} giây, hãy chép lời bằng Whisper trước để lấy mốc thời gian. Bạn cũng có thể chọn một đoạn ngắn hơn.`);
    }
    if (!reference.trim()) throw new Error('Nhập đúng lời bạn đã nói để AI đối chiếu phát âm.');

    const worker = new Worker(new URL('./pronunciation.worker.ts', import.meta.url), { type: 'module' });
    function stop() {
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
    }

    function cancel() {
      stop();
      reject(new DOMException('Đã dừng phân tích phát âm.', 'AbortError'));
    }

    signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }: MessageEvent<PronunciationUpdate>) => {
      if (data.kind === 'progress') {
        onProgress?.(data.message);
        return;
      }
      stop();
      if (data.kind === 'done') resolve(data.review);
      else if (data.kind === 'error') reject(new Error(data.message));
    };
    worker.onerror = () => {
      stop();
      reject(new Error('Không khởi động được bộ chấm phát âm trên trình duyệt này.'));
    };

    const audio = samples.slice();
    try {
      worker.postMessage({ samples: audio, reference, timings } satisfies PronunciationRequest, [audio.buffer]);
    } catch (error) {
      stop();
      reject(error);
    }
  });
}
