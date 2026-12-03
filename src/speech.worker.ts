import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { maxUntimedPronunciationSeconds, measureSpeech, type SpeechUpdate, type SpeechWordTiming } from './speech';

const model = 'Xenova/whisper-tiny.en';
const revision = '79fb389fc764e7c395bd330e9531d9d32ada7049';

env.allowLocalModels = false;
if (env.backends.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;

let transcriber: AutomaticSpeechRecognitionPipeline | undefined;
const transcriptionWindow = { chunk_length_s: 25, stride_length_s: 4 };
const noiseMarker = /\[(?:blank_audio|music|applause|silence)\]|\((?:music|applause|silence)\)/gi;

function update(message: SpeechUpdate) {
  self.postMessage(message);
}

self.addEventListener('message', async ({ data }: MessageEvent<Float32Array>) => {
  let stats;
  try {
    stats = measureSpeech(data);
  } catch (error) {
    update({ phase: 'error', message: error instanceof Error ? error.message : 'Không phân tích được tín hiệu âm thanh.' });
    return;
  }

  try {
    if (!transcriber) {
      update({ phase: 'loading' });
      transcriber = await pipeline('automatic-speech-recognition', model, {
        device: 'wasm',
        dtype: 'q8',
        revision,
        progress_callback(progress) {
          if (progress.status === 'progress_total' && progress.total > 0) {
            update({ phase: 'loading', percent: Math.min(100, Math.floor(progress.progress)) });
          }
        },
      });
    }

    update({ phase: 'transcribing' });
    const withTimings = stats.duration > maxUntimedPronunciationSeconds;
    const output = await transcriber(data, { ...transcriptionWindow, return_timestamps: withTimings ? 'word' : false })
      .catch((error: unknown) => {
        if (!withTimings) throw error;
        return transcriber!(data, transcriptionWindow);
      });
    const chunks = Array.isArray(output) ? output : [output];
    const transcript = chunks.map(item => item.text).join(' ').replace(noiseMarker, '').trim();
    if (!/[a-z]/i.test(transcript)) {
      update({ phase: 'error', message: 'Whisper chưa nhận ra lời nói tiếng Anh. Hãy thử ghi lại ở nơi yên tĩnh hoặc tự nhập bản chép.' });
      return;
    }
    const timings = chunks.flatMap(item => item.chunks ?? []).flatMap(({ text, timestamp }): SpeechWordTiming[] => {
      const start = Math.max(0, timestamp[0]);
      const end = Math.min(stats.duration, timestamp[1] ?? stats.duration);
      const word = text.replace(noiseMarker, '').trim();
      return word && Number.isFinite(start) && Number.isFinite(end) && end >= start ? [{ text: word, start, end }] : [];
    });
    update({ phase: 'done', result: { transcript, ...stats, timings: timings.length ? timings : undefined } });
  } catch {
    update({ phase: 'error', message: transcriber
      ? 'Không thể chép lời bản ghi trên thiết bị này. Hãy thử tệp ngắn hơn hoặc tự nhập bản chép.'
      : 'Không tải hoặc khởi tạo được mô hình Whisper. Kiểm tra mạng và thử lại, hoặc tự nhập bản chép.' });
  }
});
