import type { PronunciationReview, PronunciationWord } from '../content/types';
import { measureIntonation } from './intonation';
import type { PronunciationRequest, PronunciationUpdate } from './pronunciation';
import { maxUntimedPronunciationSeconds, measureSpeech, type SpeechWordTiming } from './speech';

const assetBase = '/pronunciation/';
const sampleRate = 16_000;
const modelLength = 52_323_977;
const modelHash = 'b1daf6225cd93a792c7ea2b7159eb8fed11945a38a0af4deaabea06884228308';
const cacheKey = `vstep-pronunciada-${modelHash.slice(0, 12)}`;
const ladder = [[3, 3], [2, 3], [2, 2], [1, 2], [1, 1], [0, 1], [0, 0]];
const vowels = new Set('aeiouyæøœɐɑɒɔɘəɛɜɞɤɨɪɯɵɶʉʊʌʏ');
const weakInitialH = new Set(['he', 'him', 'his', 'her', 'have', 'has', 'had', 'hers', 'himself', 'herself']);

type Phone = { ipa: string; nucleus: boolean; alts: [string, number][] };
type Syllable = { stress: number; phones: Phone[] };
type TargetWord = { text: string; char_span: [number, number]; syllables: Syllable[] };
type CompactSyllables = [number, [string, number, [string, number][]?][]][];
type Segment = { start: number; end: number; reference: string; trusted?: ReadonlySet<number> };
type TimedToken = { token: string; start: number; end: number; endsSentence: boolean };
type Boundary = { time: number; spoken: number; expected: number; gap: number; endsSentence: boolean };
type InferredPhone = { ipa: string; prob: number; heard: string | null };
type InferredWord = {
  text: string; start: number; end: number; prob: number; omitted: boolean; stress_prob?: number; phones: InferredPhone[];
};
type Inference = { words: InferredWord[] } | { error: string };

const dictionaryFiles = new Map<string, Promise<Record<string, CompactSyllables>>>();
let fallbackDictionary: Promise<Map<string, string>> | undefined;

type Runtime = {
  HEAPU8: Uint8Array;
  HEAPF32: Float32Array;
  _malloc: (size: number) => number;
  _free: (pointer: number) => void;
  lengthBytesUTF8: (text: string) => number;
  stringToUTF8: (text: string, pointer: number, size: number) => void;
  UTF8ToString: (pointer: number) => string;
  _PronunciadaWasmCreateFromBuffers: (model: number, modelSize: number, language: number, languageSize: number, threads: number) => number;
  _PronunciadaWasmDestroy: (handle: number) => void;
  _PronunciadaWasmScore: (handle: number, audio: number, samples: number, rate: number, target: number, strictness: number) => number;
};

function update(message: PronunciationUpdate) {
  self.postMessage(message);
}

function progress(message: string) {
  update({ kind: 'progress', message });
}

async function file(path: string) {
  const response = await fetch(`${assetBase}${path}`, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Không tải được dữ liệu phát âm (${response.status}). Hãy thử lại.`);
  return response;
}

async function modelBytes() {
  const url = new URL(`${assetBase}zipa-q4.onnx`, self.location.origin).href;
  const cache = await caches.open(cacheKey).catch(() => undefined);
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached) return new Uint8Array(await cached.arrayBuffer());

  const response = await file('zipa-q4.onnx');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Trình duyệt chưa hỗ trợ tải mô hình phát âm.');

  const bytes = new Uint8Array(modelLength);
  let loaded = 0;
  let lastPercent = -1;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (loaded + value.length > bytes.length) throw new Error('Tệp mô hình phát âm có kích thước không hợp lệ.');
    bytes.set(value, loaded);
    loaded += value.length;
    const percent = Math.floor(100 * loaded / modelLength);
    if (percent !== lastPercent) progress(`Đang tải mô hình phát âm ZIPA… ${percent}%`);
    lastPercent = percent;
  }
  if (loaded !== modelLength) throw new Error('Mô hình phát âm tải chưa đủ. Hãy thử lại.');

  const check = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(check, byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== modelHash) throw new Error('Phiên bản mô hình phát âm chưa khớp. Hãy thử lại sau.');
  await cache?.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => undefined);
  return bytes;
}

async function unpack(name: string) {
  const response = await file(name);
  if (!response.body) throw new Error('Không đọc được từ điển phát âm tiếng Anh.');
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
}

function guessSyllables(word: string, table: Map<string, string>): Syllable[] {
  const padded = `^${word}$`;
  const syllables: Syllable[] = [];
  let phones: Phone[] = [];
  let stress = 0;
  for (let index = 1; index < padded.length - 1; index++) {
    const pronunciation = ladder.map(([left, right]) => table.get(`${padded.slice(Math.max(0, index - left), index)}|${padded[index]}|${padded.slice(index + 1, index + 1 + right)}`)).find(value => value !== undefined);
    if (!pronunciation) continue;
    for (const symbol of pronunciation.split('_')) {
      let ipa = symbol.replace(/[012]$/, '');
      if (!ipa) continue;
      if (ipa === 'ʌ') ipa = 'ə';
      else if (ipa === 'ə˞') ipa = 'ɜ˞';
      const nucleus = vowels.has(ipa[0]);
      if (nucleus && phones.some(phone => phone.nucleus)) {
        syllables.push({ stress, phones });
        phones = [];
      }
      if (nucleus) stress = Number(symbol.match(/[012]$/)?.[0] ?? 0);
      phones.push({ ipa, nucleus, alts: [] });
    }
  }
  if (phones.some(phone => phone.nucleus)) syllables.push({ stress, phones });
  else if (syllables.length) syllables.at(-1)?.phones.push(...phones);
  return syllables;
}

function adjustConnectedSpeech(words: TargetWord[]) {
  const addAlt = (phone: Phone, ipa: string, probability: number) => {
    if (phone.ipa !== ipa && !phone.alts.some(([name]) => name === ipa)) phone.alts.push([ipa, Math.log(probability)]);
  };
  for (let index = 0; index < words.length; index++) {
    const word = words[index];
    const next = words[index + 1]?.syllables[0].phones[0];
    const phones = word.syllables.flatMap(syllable => syllable.phones);
    const last = phones.at(-1)!;
    const previous = phones.at(-2);
    if (previous && (last.ipa === 't' || last.ipa === 'd')) {
      if (next?.nucleus && (previous.nucleus || ['ɹ', 'n'].includes(previous.ipa))) {
        addAlt(last, 'ɾ', 0.25);
        if (last.ipa === 't') addAlt(last, 'd', 0.25);
      }
      if (!previous.nucleus && previous.ipa !== 'ɹ') addAlt(last, '', next && !next.nucleus ? 0.25 : 0.1);
      if (last.ipa === 't' && next && !next.nucleus) addAlt(last, 'ʔ', 0.1);
    }
    const token = word.text.toLowerCase();
    if (index > 0 && weakInitialH.has(token) && phones[0].ipa === 'h') addAlt(phones[0], '', 0.5);
    if (token === 'the' && next?.nucleus) addAlt(last, 'i', 0.5);
  }
}

function normalizeReference(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[’‘`ʼ]/g, "'").trim();
}

function tokensIn(text: string) {
  return [...normalizeReference(text).matchAll(/[a-z]+(?:'[a-z]+)*|\d+/gi)].map(token => token[0]);
}

function matchedReference(spoken: TimedToken[], reference: string[]) {
  const width = reference.length + 1;
  const distances = new Uint16Array((spoken.length + 1) * width);
  for (let index = 0; index < width; index++) distances[index] = index;
  const expected = reference.map(word => word.toLowerCase());

  for (let row = 1; row <= spoken.length; row++) {
    const at = row * width;
    distances[at] = row;
    for (let col = 1; col < width; col++) {
      const mismatch = spoken[row - 1].token === expected[col - 1] ? 0 : 1;
      distances[at + col] = Math.min(distances[at + col - 1] + 1, distances[at + col - width] + 1, distances[at + col - width - 1] + mismatch);
    }
  }

  const indices = new Int32Array(spoken.length).fill(-1);
  let row = spoken.length;
  let col = reference.length;
  while (row && col) {
    const at = row * width + col;
    const same = spoken[row - 1].token === expected[col - 1];
    if (distances[at] === distances[at - width - 1] + (same ? 0 : 1)) {
      if (same) indices[row - 1] = col - 1;
      row--;
      col--;
    } else if (distances[at] === distances[at - width] + 1) row--;
    else col--;
  }
  return indices;
}

function planSegments(reference: string, timings: readonly SpeechWordTiming[], duration: number): Segment[] {
  const expected = tokensIn(reference);
  const spoken: TimedToken[] = [];
  for (const timing of timings) {
    const start = Math.max(0, timing.start);
    const end = Math.min(duration, timing.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || start >= duration) continue;
    const previous = spoken.at(-1);
    if (previous && start < previous.start - 0.15) continue;
    tokensIn(timing.text).forEach(token => spoken.push({ token: token.toLowerCase(), start, end, endsSentence: /[.!?][”"']?$/.test(timing.text) }));
  }
  if (Math.min(expected.length, spoken.length) < 3) throw new Error('Whisper chưa có đủ mốc từ để chia bản ghi dài. Hãy chép lời lại hoặc chọn một đoạn ngắn hơn.');
  if (Math.max(expected.length, spoken.length) > 2400) throw new Error('Bản chép quá dài để căn với bản ghi. Hãy chia bài nói thành các đoạn.');

  const indices = matchedReference(spoken, expected);
  const correct = new Uint16Array(spoken.length + 1);
  const first = spoken[0];
  const last = spoken.at(-1)!;
  const cuts: Boundary[] = [{ time: Math.max(0, first.start - 0.35), spoken: 0, expected: Math.max(0, indices[0]), gap: 0, endsSentence: false }];
  for (let index = 0; index < spoken.length; index++) {
    correct[index + 1] = correct[index] + Number(indices[index] !== -1);
    const left = spoken[index];
    const right = spoken[index + 1];
    if (!right || indices[index] < 0 || indices[index + 1] !== indices[index] + 1 || right.start < left.end - 0.04 || right.start <= left.start) continue;
    cuts.push({ time: (left.end + right.start) / 2, spoken: index + 1, expected: indices[index + 1], gap: right.start - left.end, endsSentence: left.endsSentence });
  }
  const lastMatch = indices[indices.length - 1];
  cuts.push({ time: Math.min(duration, last.end + 0.35), spoken: spoken.length, expected: lastMatch >= 0 ? lastMatch + 1 : expected.length, gap: 0, endsSentence: true });

  const segments: Segment[] = [];
  let current = 0;
  while (current < cuts.length - 1) {
    const from = cuts[current];
    let best = -1;
    let rank = -Infinity;
    for (let index = current + 1; index < cuts.length; index++) {
      const to = cuts[index];
      const length = to.time - from.time;
      if (length > 35) break;
      if (length < 1) continue;
      const referenceLength = to.expected - from.expected;
      const matching = correct[to.spoken] - correct[from.spoken];
      if (referenceLength < 3 || referenceLength > 240 || matching < 0.82 * Math.max(referenceLength, to.spoken - from.spoken)) continue;
      if (expected.slice(from.expected, to.expected).some(word => /^\d/.test(word))) continue;
      const suitability = (index === cuts.length - 1 ? 4 : 0) + Math.min(0.8, to.gap) * 2 + Number(to.endsSentence) * 0.6 - Math.abs(25 - length) / 10;
      if (suitability > rank) { best = index; rank = suitability; }
    }
    if (best >= 0) {
      const end = cuts[best];
      const trusted = new Set<number>();
      for (let index = from.spoken; index < end.spoken; index++) {
        if (indices[index] >= from.expected && indices[index] < end.expected) trusted.add(indices[index] - from.expected);
      }
      segments.push({ start: from.time, end: end.time, reference: expected.slice(from.expected, end.expected).join(' '), trusted });
      current = best;
    } else {
      current++;
    }
  }
  if (!segments.length) throw new Error('Không tìm được đoạn đủ khớp với mốc Whisper. Hãy kiểm tra bản chép, viết số thành chữ như đã nói hoặc chọn đoạn ngắn hơn.');
  return segments;
}

function dictionary(initial: string) {
  if (!dictionaryFiles.has(initial)) dictionaryFiles.set(initial, unpack(`en-${initial}.bin`).then(response => response.json()));
  return dictionaryFiles.get(initial)!;
}

function loadFallbackDictionary() {
  fallbackDictionary ??= unpack('en-lts.bin').then(async response => new Map((await response.text()).trimEnd().split('\n').map(line => {
    const tab = line.indexOf('\t');
    return [line.slice(0, tab), line.slice(tab + 1)];
  })));
  return fallbackDictionary;
}

async function buildTarget(reference: string, trusted?: ReadonlySet<number>) {
  const text = normalizeReference(reference);
  if (/\d/.test(text)) throw new Error('Hãy viết số thành chữ tiếng Anh, đúng như bạn đã đọc trong bản ghi.');
  const tokens = [...text.matchAll(/[a-z]+(?:'[a-z]+)*/gi)];
  if (!tokens.length) throw new Error('Bản chép chưa có từ tiếng Anh để đối chiếu.');
  if (tokens.length > 240) throw new Error('Hãy dùng bản chép tối đa 240 từ khớp với đoạn được phân tích.');

  const initials = [...new Set(tokens.map(token => token[0][0].toLowerCase()))];
  const dictionaries = new Map(await Promise.all(initials.map(async initial => [initial, await dictionary(initial)] as const)));
  const words: TargetWord[] = [];
  const reliable: boolean[] = [];
  let guesses: Map<string, string> | undefined;
  for (const [index, token] of tokens.entries()) {
    const label = token[0];
    const word = label.toLowerCase();
    const dictionary = dictionaries.get(word[0]);
    const row = dictionary && Object.hasOwn(dictionary, word) ? dictionary[word] : undefined;
    if (!row && !guesses) guesses = await loadFallbackDictionary();
    const syllables = row
      ? row.map(([stress, phones]) => ({ stress, phones: phones.map(([ipa, nucleus, alts]) => ({ ipa, nucleus: Boolean(nucleus), alts: [...(alts ?? [])] })) }))
      : guessSyllables(word, guesses!);
    if (!syllables.length) continue;
    words.push({ text: label, char_span: [token.index, token.index + label.length], syllables });
    reliable.push(Boolean(row) && (trusted?.has(index) ?? true));
  }
  if (!reliable.some(Boolean)) throw new Error('Từ điển chưa có đủ từ để chấm bản ghi này.');
  adjustConnectedSpeech(words);
  const target = { format: 'pronunciada-target', version: 1, lang: 'en', text, warnings: [], words };
  return { target, reliable };
}

function createScorer(module: Runtime, model: Uint8Array, language: Uint8Array) {
  const modelPointer = module._malloc(model.length);
  const languagePointer = module._malloc(language.length);
  let handle: number;
  try {
    if (!modelPointer || !languagePointer) throw new Error('Thiết bị không đủ bộ nhớ để mở mô hình phát âm.');
    module.HEAPU8.set(model, modelPointer);
    module.HEAPU8.set(language, languagePointer);
    handle = module._PronunciadaWasmCreateFromBuffers(modelPointer, model.length, languagePointer, language.length, 1);
  } finally {
    module._free(modelPointer);
    module._free(languagePointer);
  }
  if (!handle) throw new Error('Không khởi tạo được mô hình phát âm.');
  return handle;
}

function scoreAudio(module: Runtime, handle: number, samples: Float32Array, target: string) {
  const size = module.lengthBytesUTF8(target) + 1;
  const textPointer = module._malloc(size);
  const audioPointer = module._malloc(samples.length * Float32Array.BYTES_PER_ELEMENT);
  let resultPointer = 0;
  try {
    if (!textPointer || !audioPointer) throw new Error('Thiết bị không đủ bộ nhớ để chấm đoạn này.');
    module.stringToUTF8(target, textPointer, size);
    module.HEAPF32.set(samples, audioPointer / Float32Array.BYTES_PER_ELEMENT);
    resultPointer = module._PronunciadaWasmScore(handle, audioPointer, samples.length, sampleRate, textPointer, 0.5);
    if (!resultPointer) throw new Error('Mô hình không trả về kết quả phát âm.');
    return JSON.parse(module.UTF8ToString(resultPointer)) as Inference;
  } finally {
    module._free(resultPointer);
    module._free(audioPointer);
    module._free(textPointer);
  }
}

async function loadRuntime() {
  const url = new URL(`${assetBase}scorer-runtime.mjs`, self.location.origin).href;
  const { default: createModule } = await import(/* @vite-ignore */ url) as { default: (options: { locateFile: (name: string) => string }) => Promise<Runtime> };
  return createModule({ locateFile: name => `${assetBase}${name}` });
}

function reviewWords(inference: InferredWord[], words: TargetWord[], reliable: boolean[], duration: number) {
  const review: PronunciationWord[] = [];
  let total = 0;
  let checked = 0;
  for (const [index, word] of inference.entries()) {
    if (!reliable[index] || word.omitted || !Number.isFinite(word.prob) || !Number.isFinite(word.start) || !Number.isFinite(word.end) || word.end <= word.start || word.start >= duration) continue;
    const score = Math.max(0, Math.min(10, word.prob * 10));
    total += score;
    checked++;
    const primaryStress = words[index].syllables.findIndex(syllable => syllable.stress === 1);
    const stress = words[index].syllables.length > 1 && primaryStress >= 0 && (word.stress_prob ?? 1) < 0.65
      ? `Thử nhấn rõ âm tiết ${primaryStress + 1}.` : undefined;
    if (score >= 7.5 && !stress) continue;
    const weak = [...word.phones].sort((a, b) => a.prob - b.prob)[0];
    const expected = weak && weak.prob < 0.75 ? weak.ipa : undefined;
    const heard = expected && weak.heard && weak.heard !== expected ? weak.heard : undefined;
    review.push({ word: word.text.slice(0, 45), start: Math.max(0, word.start), end: Math.min(duration, word.end), score, expected, heard, stress });
  }
  if (!checked) return undefined;
  return { score: total / checked, checked, words: review.sort((a, b) => a.score - b.score).slice(0, 15).sort((a, b) => a.start - b.start) };
}

self.addEventListener('message', async ({ data: { samples, reference, timings } }: MessageEvent<PronunciationRequest>) => {
  try {
    const { duration } = measureSpeech(samples);
    const segments = duration > maxUntimedPronunciationSeconds
      ? planSegments(reference, timings ?? [], duration)
      : [{ start: 0, end: duration, reference }];
    progress('Đang tra âm vị tiếng Anh…');
    const targets = await Promise.all(segments.map(segment => buildTarget(segment.reference, segment.trusted)));
    dictionaryFiles.clear();
    fallbackDictionary = undefined;
    progress('Đang mở mô hình phát âm Pronunciada…');
    const [module, model, language] = await Promise.all([loadRuntime(), modelBytes(), file('pronunciada-en.bin').then(async response => new Uint8Array(await response.arrayBuffer()))]);
    const handle = createScorer(module, model, language);
    const groups: { start: number; end: number; scoreTotal: number; checked: number; words: PronunciationWord[] }[] = [];
    try {
      for (const [index, segment] of segments.entries()) {
        progress(segments.length === 1 ? 'Đang đối chiếu âm vị và đo ngữ điệu…' : `Đang đối chiếu âm vị đoạn ${index + 1}/${segments.length}…`);
        const { target, reliable } = targets[index];
        const pcm = samples.subarray(Math.floor(segment.start * sampleRate), Math.ceil(segment.end * sampleRate));
        const inference = scoreAudio(module, handle, pcm, JSON.stringify(target));
        if ('error' in inference) continue;
        const data = reviewWords(inference.words, target.words, reliable, pcm.length / sampleRate);
        if (!data || (segment.trusted && data.checked < Math.ceil(reliable.filter(Boolean).length * 0.7))) continue;
        const words = data.words.map(word => ({ ...word, start: segment.start + word.start, end: Math.min(segment.end, segment.start + word.end) }));
        const last = groups.at(-1);
        if (last?.end === segment.start) {
          last.end = segment.end;
          last.scoreTotal += data.score * data.checked;
          last.checked += data.checked;
          last.words.push(...words);
        } else {
          groups.push({ start: segment.start, end: segment.end, scoreTotal: data.score * data.checked, checked: data.checked, words });
        }
      }
    } finally {
      module._PronunciadaWasmDestroy(handle);
    }
    const best = groups.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    if (!best) throw new Error('Mô hình chưa căn được bản chép với bản ghi. Hãy kiểm tra khớp nội dung và thử lại.');
    progress('Đang đo ngữ điệu trên toàn bản ghi…');
    const review: PronunciationReview = {
      score: best.scoreTotal / best.checked,
      checked: best.checked,
      words: best.words.sort((a, b) => a.score - b.score).slice(0, 15).sort((a, b) => a.start - b.start),
      intonation: measureIntonation(samples),
      coverage: { start: best.start, end: best.end },
    };
    update({ kind: 'done', review });
  } catch (error) {
    update({ kind: 'error', message: error instanceof Error ? error.message : 'Phân tích phát âm bị gián đoạn. Hãy thử lại.' });
  }
});
