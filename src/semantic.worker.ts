import { env, pipeline } from '@huggingface/transformers';

export type ReviewSignal = { cue: string; excerpt?: string };
export type ReviewMessage = { type: 'loading' | 'analyzing' } | { type: 'done'; items: ReviewSignal[] } | { type: 'error' };

env.allowLocalModels = false;
if (env.backends.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;

function parts(text: string) {
  return (text.match(/[^.!?\n]+[.!?]?/g) ?? [text]).flatMap((sentence) => {
    const words = sentence.trim().split(/\s+/);
    return Array.from({ length: Math.ceil(words.length / 45) }, (_, index) => words.slice(index * 45, index * 45 + 45).join(' '));
  }).filter((sentence) => sentence.split(/\s+/).length >= 3).slice(0, 36);
}

function send(message: ReviewMessage) {
  self.postMessage(message);
}

self.onmessage = async ({ data }: MessageEvent<{ response: string; cues: string[] }>) => {
  try {
    const excerpts = parts(data.response);
    if (!excerpts.length) {
      send({ type: 'done', items: data.cues.map((cue) => ({ cue })) });
      return;
    }
    send({ type: 'loading' });
    const extract = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { device: 'wasm', dtype: 'q8' });
    send({ type: 'analyzing' });
    const vectors = (await extract([...data.cues, ...excerpts], { pooling: 'mean', normalize: true })).tolist() as number[][];
    const cueVectors = vectors.slice(0, data.cues.length);
    const excerptVectors = vectors.slice(data.cues.length);
    const items = cueVectors.map((query, index) => {
      const closest = excerptVectors.reduce(({ rank, match }, candidate, position) => {
        const score = candidate.reduce((total, value, dimension) => total + value * query[dimension], 0);
        return score > rank ? { rank: score, match: position } : { rank, match };
      }, { rank: 0, match: 0 });
      return { cue: data.cues[index], excerpt: closest.rank >= .42 ? excerpts[closest.match] : undefined };
    });
    send({ type: 'done', items });
  } catch {
    send({ type: 'error' });
  }
};
