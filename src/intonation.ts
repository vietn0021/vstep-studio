const inputRate = 16_000;
const stride = 4;
const analysisRate = inputRate / stride;
const lagMin = Math.floor(analysisRate / 600);
const lagMax = Math.ceil(analysisRate / 55);
const pairCount = 132;
const frameSize = pairCount + lagMax + 1;
const hopSize = 320;
const hopSeconds = hopSize / analysisRate;
const maxAperiodicity = 0.18;
const windowSeconds = 2.4;

type Pitch = {
  value: number;
  alternatives: number[];
};
type VoicedFrame = { time: number; pitch: number };
export type IntonationResult = {
  score: number;
  range: number;
  advice: string[];
  moments: { start: number; end: number; tip: string }[];
};

function prepare(samples: Float32Array): Float32Array {
  const signal = new Float32Array(Math.floor(samples.length / stride));
  let smoothed = 0;
  let baseline = 0;
  for (let i = 0; i < signal.length; i++) {
    const offset = i * stride;
    const average = (samples[offset] + samples[offset + 1] + samples[offset + 2] + samples[offset + 3]) / stride;
    smoothed += 0.48 * ((Number.isFinite(average) ? average : 0) - smoothed);
    baseline += 0.07 * (smoothed - baseline);
    signal[i] = smoothed - baseline;
  }
  return signal;
}

function quantile(sorted: ArrayLike<number>, fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const before = Math.floor(position);
  const after = Math.ceil(position);
  return sorted[before] + (position - before) * (sorted[after] - sorted[before]);
}

function framePowers(signal: Float32Array): Float64Array {
  const count = Math.max(0, Math.floor((signal.length - frameSize) / hopSize) + 1);
  return Float64Array.from({ length: count }, (_, index) => {
    const offset = index * hopSize;
    let sum = 0;
    let squares = 0;
    for (let i = offset; i < offset + frameSize; i++) {
      const sample = signal[i];
      sum += sample;
      squares += sample * sample;
    }
    return Math.max(0, squares / frameSize - (sum / frameSize) ** 2);
  });
}

function interpolatedPitch(curve: Float64Array, lag: number): number {
  const before = curve[lag - 1];
  const center = curve[lag];
  const after = curve[lag + 1];
  const curvature = before + after - 2 * center;
  const offset = curvature > 0 ? Math.max(-0.5, Math.min(0.5, (before - after) / (2 * curvature))) : 0;
  return 12 * Math.log2(analysisRate / (lag + offset));
}

function estimatePitch(signal: Float32Array, offset: number, curve: Float64Array): Pitch | undefined {
  // YIN cumulative mean-normalized difference (de Cheveigné and Kawahara, 2002).
  let runningDifference = 0;
  curve[0] = 1;
  for (let lag = 1; lag <= lagMax + 1; lag++) {
    let difference = 0;
    for (let i = offset; i < offset + pairCount; i++) {
      const delta = signal[i] - signal[i + lag];
      difference += delta * delta;
    }
    runningDifference += difference;
    curve[lag] = runningDifference > 0 ? difference * lag / runningDifference : 1;
  }

  let best: number | undefined;
  const alternatives: number[] = [];
  for (let lag = lagMin; lag <= lagMax; lag++) {
    if (curve[lag] > maxAperiodicity || curve[lag] > curve[lag - 1] || curve[lag] >= curve[lag + 1]) continue;
    const pitch = interpolatedPitch(curve, lag);
    if (pitch < 12 * Math.log2(55) || pitch > 12 * Math.log2(600)) continue;
    if (best === undefined) best = pitch;
    else if (Math.abs(pitch - best + 12) < 2) alternatives.push(pitch);
  }
  return best === undefined ? undefined : { value: best, alternatives };
}

function closePitchNeighbor(track: (Pitch | undefined)[], index: number, direction: -1 | 1): number | undefined {
  for (let gap = 1; gap <= 3; gap++) {
    const neighbor = track[index + direction * gap];
    if (neighbor) return neighbor.value;
  }
  return undefined;
}

function voicedFrames(track: (Pitch | undefined)[]): VoicedFrame[] {
  return track.flatMap((frame, index) => {
    if (!frame) return [];
    const previous = closePitchNeighbor(track, index, -1);
    const next = closePitchNeighbor(track, index, 1);
    let pitch = frame.value;

    // Correct isolated octave errors only when both neighbors provide the same local reference.
    if (previous !== undefined && next !== undefined && Math.abs(previous - next) < 2.5) {
      const reference = (previous + next) / 2;
      if (Math.abs(Math.abs(pitch - reference) - 12) < 2.5) {
        const match = frame.alternatives.find((alternative) => Math.abs(alternative - reference) < 2);
        if (match === undefined) return [];
        pitch = match;
      }
    }

    if (![previous, next].some((neighbor) => neighbor !== undefined && Math.abs(neighbor - pitch) < 7)) return [];
    return [{ time: (index * hopSize + frameSize / 2) / analysisRate, pitch }];
  });
}

function pitchSpread(frames: readonly VoicedFrame[]): number {
  const sorted = frames.map(({ pitch }) => pitch).sort((a, b) => a - b);
  return quantile(sorted, 0.9) - quantile(sorted, 0.1);
}

function practiceMoments(frames: VoicedFrame[], duration: number): IntonationResult['moments'] {
  const windows: { start: number; end: number; spread: number; count: number }[] = [];
  for (let from = 0; from < frames.length;) {
    const bucketEnd = (Math.floor(frames[from].time / windowSeconds) + 1) * windowSeconds;
    let to = from + 1;
    while (to < frames.length && frames[to].time < bucketEnd) to++;
    const start = frames[from].time;
    const end = frames[to - 1].time;
    const count = to - from;
    if (count >= 14 && end - start >= 1.1 && count * hopSeconds >= 0.6 * (end - start)) {
      windows.push({ start, end, count, spread: pitchSpread(frames.slice(from, to)) });
    }
    from = to;
  }

  const lessMovement = windows.filter(({ spread }) => spread < 1.25).sort((a, b) => b.count - a.count || a.spread - b.spread).slice(0, 2);
  const varied = windows.filter(({ spread }) => spread >= 4).sort((a, b) => b.spread - a.spread).slice(0, 1);
  return [
    ...lessMovement.map(({ start, end }) => ({ start, end, tip: 'Cao độ thay đổi ít ở đoạn này. Chọn một từ mang ý chính và thử đổi nhẹ cao độ ở từ đó.' })),
    ...varied.map(({ start, end }) => ({ start, end, tip: 'Cao độ thay đổi rõ ở đoạn này. Nghe lại xem điểm nhấn có khớp với ý bạn muốn truyền đạt.' })),
  ].sort((a, b) => a.start - b.start).map(({ start, end, tip }) => ({
    start: Math.floor(Math.max(0, start - hopSeconds / 2) * 10) / 10,
    end: Math.min(duration, Math.ceil((end + hopSeconds / 2) * 10) / 10),
    tip,
  }));
}

export function measureIntonation(samples: Float32Array): IntonationResult | undefined {
  if (samples.length < inputRate * 1.6) return;
  const signal = prepare(samples);
  const powers = framePowers(signal);
  const powerFloor = Math.max(0.0015 ** 2, quantile(powers.slice().sort(), 0.8) * 0.0125);
  const curve = new Float64Array(lagMax + 2);
  const frames = voicedFrames(Array.from(powers, (power, index) =>
    power >= powerFloor ? estimatePitch(signal, index * hopSize, curve) : undefined,
  ));
  if (frames.length < 18) return;
  const voicedSpan = frames[frames.length - 1].time - frames[0].time + hopSeconds;
  if (voicedSpan < 1.6 || frames.length * hopSeconds < 0.1 * voicedSpan) return;

  const spread = pitchSpread(frames);
  const advice = [
    spread < 2
      ? 'Cao độ thay đổi ít ở các đoạn đo được. Thử đổi nhẹ cao độ ở từ mang ý chính, rồi nghe lại hai lần đọc.'
      : 'Bản thu có thay đổi cao độ. Nghe lại để xem những từ bạn muốn nhấn có dễ nhận ra không.',
    'Đọc cùng một câu với hai điểm nhấn khác nhau và so sánh ý nghĩa người nghe có thể nhận được.',
  ];

  // A descriptive scale with diminishing credit for range, capped at one octave.
  const scale = Math.min(spread / 12, 1);
  return {
    score: Math.round((1 - (1 - scale) ** 2) * 100) / 10,
    range: Math.round(spread * 10) / 10,
    advice,
    moments: practiceMoments(frames, samples.length / inputRate),
  };
}
