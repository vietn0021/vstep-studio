const sampleRate = 16_000;
export const maxSpeechSeconds = 360;
export const maxUntimedPronunciationSeconds = 60;
export const maxSpeechFileSize = 64 * 1024 * 1024;

export type SpeechWordTiming = { text: string; start: number; end: number };

export type SpeechAnalysis = {
  transcript: string;
  duration: number;
  voiced: number;
  longestPause: number;
  pauses: number;
  timings?: SpeechWordTiming[];
};

export type SpeechProgress = { phase: 'loading'; percent?: number } | { phase: 'transcribing' };
export type SpeechUpdate = SpeechProgress | { phase: 'done'; result: SpeechAnalysis } | { phase: 'error'; message: string };

export async function decodeSpeechAudio(blob: Blob) {
  if (blob.size > maxSpeechFileSize) throw new Error('Chọn tệp âm thanh nhỏ hơn 64 MB.');

  let audio: AudioBuffer;
  try {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    audio = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error('Không giải mã được tệp. Hãy thử MP3, WAV hoặc ghi âm lại trên trình duyệt.');
  }
  if (audio.duration > maxSpeechSeconds) throw new Error('Bản ghi vượt quá 6 phút. Hãy cắt tệp theo từng phần thi rồi thử lại.');

  const mono = new Float32Array(audio.length);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let index = 0; index < samples.length; index++) mono[index] += samples[index] / audio.numberOfChannels;
  }
  return mono;
}

export function measureSpeech(samples: Float32Array): Omit<SpeechAnalysis, 'transcript' | 'timings'> {
  const duration = samples.length / sampleRate;
  const frameSize = 320;
  const volumes = new Float32Array(Math.ceil(samples.length / frameSize));
  for (let frame = 0; frame < volumes.length; frame++) {
    const first = frame * frameSize;
    const last = Math.min(first + frameSize, samples.length);
    let sum = 0;
    let squares = 0;
    for (let index = first; index < last; index++) {
      const sample = samples[index];
      sum += sample;
      squares += sample * sample;
    }
    const count = last - first;
    volumes[frame] = Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
  }

  // shortcut: simple energy gate estimates speech, switch to a VAD model if noise needs to be distinguished reliably.
  const levels = volumes.slice().sort();
  const floor = levels[Math.floor(levels.length * 0.15)] ?? 0;
  const speechLevel = levels[Math.floor(levels.length * 0.93)] ?? 0;
  const threshold = Math.min(Math.max(0.003, floor * 2.4), Math.max(0.003, speechLevel * 0.36));
  const runs: { start: number; end: number }[] = [];
  let start = 0;
  for (let frame = 0; frame <= volumes.length; frame++) {
    if (volumes[frame] >= threshold) continue;
    if (frame - start >= 3) runs.push({ start: start * frameSize / sampleRate, end: Math.min(duration, frame * frameSize / sampleRate) });
    start = frame + 1;
  }

  const voiced = runs.reduce((total, run) => total + run.end - run.start, 0);
  if (duration < 0.5 || voiced < 0.3) throw new Error('Bản ghi quá ngắn hoặc không phát hiện tiếng nói. Hãy nói rõ gần micrô và thử lại.');

  const pauses = runs.slice(1).map((run, index) => run.start - runs[index].end).filter(seconds => seconds >= 0.5 - 1e-8);
  return { duration, voiced: Math.min(duration, voiced), longestPause: Math.max(0, ...pauses), pauses: pauses.length };
}
