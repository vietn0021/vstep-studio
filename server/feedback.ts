import type { Correction, OpenFeedback, OpenSkill, OpenTask, SpeechFeedback, SpeechMetrics } from '../content/types';

const tokens = (text: string) => text.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?|\d+/g) ?? [];
const oneDecimal = (score: number) => Math.round(score * 10) / 10;

const rules: { pattern: RegExp; replace: string; lesson: string }[] = [
  { pattern: /\bI am agree\b/gi, replace: 'I agree', lesson: 'Agree là động từ. Dùng trực tiếp sau chủ ngữ.' },
  { pattern: /\bI was agree\b/gi, replace: 'I agreed', lesson: 'Để nói về quá khứ, dùng agreed.' },
  { pattern: /\b(?:can|could|should|must|might|will) to ([a-z]+)\b/gi, replace: '$1', lesson: 'Sau động từ khuyết thiếu, dùng động từ nguyên mẫu.' },
  { pattern: /\bdiscuss about\b/gi, replace: 'discuss', lesson: 'Discuss đi trực tiếp với chủ đề thảo luận.' },
  { pattern: /\bdepend of\b/gi, replace: 'depend on', lesson: 'Cụm đúng là depend on.' },
  { pattern: /\blisten music\b/gi, replace: 'listen to music', lesson: 'Listen cần to trước danh từ chỉ nội dung nghe.' },
  { pattern: /\bone of the main reason\b/gi, replace: 'one of the main reasons', lesson: 'Dùng danh từ số nhiều sau one of the.' },
  { pattern: /\b(?:many|several) (?:informations|information|advices|advice)\b/gi, replace: 'a lot of', lesson: 'Information và advice là danh từ không đếm được.' },
  { pattern: /\b(informations|advices|equipments|homeworks)\b/gi, replace: '$1', lesson: 'Danh từ không đếm được giữ dạng số ít trong cách dùng này.' },
  { pattern: /\bmore easier\b/gi, replace: 'easier', lesson: 'Dùng một cách tạo dạng so sánh hơn.' },
  { pattern: /\bthe most easiest\b/gi, replace: 'the easiest', lesson: 'Dùng một cách tạo dạng so sánh nhất.' },
  { pattern: /\b(most|many|some|these|those) people is\b/gi, replace: '$1 people are', lesson: 'Dùng are khi people là chủ ngữ số nhiều.' },
  { pattern: /\b(most|many|some|these|those) people has\b/gi, replace: '$1 people have', lesson: 'Dùng have khi people là chủ ngữ số nhiều.' },
  { pattern: /\bon (your|their|our) ownself\b/gi, replace: 'on $1 own', lesson: 'Dùng cụm on your own để diễn đạt “tự mình”.' },
  { pattern: /\b(?:becuase|definately|enviroment|recieve|writting|ocassion)\b/gi, replace: '', lesson: 'Kiểm tra lại chính tả và ghi từ đúng vào sổ từ vựng.' },
];

const spellings: Record<string, string> = {
  becuase: 'because', definately: 'definitely', enviroment: 'environment', recieve: 'receive', writting: 'writing', ocassion: 'occasion',
};

function findCorrections(text: string, skill: OpenSkill): Correction[] {
  const corrections = rules.flatMap(({ pattern, replace, lesson }) => {
    const match = Array.from(text.matchAll(pattern))[0];
    if (!match) return [];
    const original = match[0];
    let revision = original.replace(pattern, replace);
    if (lesson.startsWith('Sau động từ')) revision = original.replace(/ to /i, ' ');
    if (lesson.startsWith('Information và')) revision = `a lot of ${/advice/i.test(original) ? 'advice' : 'information'}`;
    if (lesson.startsWith('Danh từ không')) revision = original.slice(0, -1);
    if (!replace) revision = spellings[original.toLowerCase()];
    return [{ original, revision, lesson }];
  });
  const repeated = [...text.matchAll(/\b([a-z]{2,})\s+\1\b/gi)].find((match) => !['had', 'that', 'is', 'do', 'can', 'will'].includes(match[1].toLowerCase()));
  if (repeated) corrections.push({ original: repeated[0], revision: repeated[1], lesson: 'Đọc lại câu và bỏ từ xuất hiện hai lần liên tiếp nếu không cần nhấn mạnh.' });
  if (skill === 'writing' && /(^|\s)i(?=\s|['’])/m.test(text)) corrections.push({ original: 'i', revision: 'I', lesson: 'Viết hoa đại từ I.' });
  return corrections;
}

const commonWords = new Set('about after answer because before choose compare describe discuss explain first main make might opening other point reason should some specific support than that their them there these they this three topic using what when where which while will with would your'.split(' '));
const stem = (word: string) => word.length > 5 ? word.replace(/(?:ing|ed|s)$/, '') : word.replace(/s$/, '');

function evaluateSpeech(metrics: SpeechMetrics, minimum: number): SpeechFeedback {
  const wordsPerMinute = Math.round(metrics.spokenWords / metrics.duration * 60);
  const activeRatio = metrics.voiced / metrics.duration;
  const pacing = Math.min(1, wordsPerMinute / 80, 190 / Math.max(1, wordsPerMinute));
  const continuity = Math.min(1, activeRatio / .55) * Math.min(1, 3 / Math.max(1, metrics.longestPause));
  const coverage = Math.min(1, metrics.spokenWords / minimum);
  const advice = [];
  if (wordsPerMinute < 80) advice.push('Tập nói từng cụm ý liền mạch. Đọc lại bản chép ở tốc độ tự nhiên và ghi âm thêm một lượt.');
  if (wordsPerMinute > 190) advice.push('Giảm tốc độ và ngắt nhẹ sau mỗi ý chính để người nghe dễ theo dõi.');
  if (metrics.longestPause > 3) advice.push('Nghe lại khoảng ngắt dài nhất. Chuẩn bị một cụm chuyển ý như For example hoặc Another reason is… để tiếp tục.');
  if (activeRatio < .5 && metrics.longestPause <= 3) advice.push('Nối các câu có cùng ý bằng because, for example hoặc so thay vì ngừng giữa chừng.');
  if (coverage < .75) advice.push('Mở rộng câu trả lời bằng một lý do và một ví dụ cụ thể, rồi ghi âm lại.');
  if (!advice.length) advice.push('Giữ nhịp này khi chuyển từ ý chính sang ví dụ. Nghe lại để kiểm tra các từ khóa được nhấn rõ.');
  const score = oneDecimal((pacing * .4 + continuity * .35 + coverage * .25) * 10);
  return { ...metrics, wordsPerMinute, score, advice };
}

export function evaluateOpen(task: OpenTask, text: string, skill: OpenSkill, metrics?: SpeechMetrics): OpenFeedback {
  const words = tokens(text);
  const distinct = new Set(words.map(stem));
  const lengthRatio = Math.min(1, words.length / task.minimum);
  const corrections = findCorrections(text, skill);
  const cueChecks = (task.cues.length ? task.cues : [task.prompt]).map((cue) => ({ cue, keywords: tokens(cue).filter((word) => word.length >= 4 && !commonWords.has(word)).map(stem) }));
  const checkable = cueChecks.filter(({ keywords }) => keywords.length > 0);
  const reviewCues = checkable.filter(({ keywords }) => !keywords.some((word) => distinct.has(word))).map(({ cue }) => cue);
  const coverage = checkable.length ? 1 - reviewCues.length / checkable.length : 1;
  const paragraphs = text.trim().split(/\n\s*\n/).filter((paragraph) => paragraph.trim());
  const connectors = text.match(/\b(?:for example|firstly|first|also|however|therefore|as a result|because|in addition|on the other hand|in conclusion|overall|for instance|although|so that)\b/gi) ?? [];
  const signalCount = new Set(connectors.map((word) => word.toLowerCase())).size;
  const organization = skill === 'writing'
    ? 0.65 * Math.min(1, paragraphs.length / (task.minimum >= 250 ? 4 : 3)) + 0.35 * Math.min(1, signalCount / 3)
    : Math.min(1, signalCount / 3);
  const range = Math.min(1, distinct.size / Math.max(1, Math.min(words.length, task.minimum) * .65));
  const score = (value: number) => oneDecimal(words.length ? value * 10 : 0);
  const criteria = [
    { label: 'Hoàn thành yêu cầu', score: score(lengthRatio * (0.65 + 0.35 * coverage)), note: `${words.length}/${task.minimum} từ để tự đối chiếu. ${task.cues.length ? 'Xem lại các ý được gợi ý bên dưới.' : 'Đối chiếu nội dung với từng yêu cầu trong đề.'}` },
    { label: 'Tổ chức ý', score: score(lengthRatio * (0.35 + 0.65 * organization)), note: skill === 'writing' ? `Tìm thấy ${paragraphs.length} đoạn và ${signalCount} cụm liên kết. Dùng mỗi đoạn cho một ý có ví dụ.` : `Tìm thấy ${signalCount} cụm liên kết trong bản chép. Nêu ý, lý do và một ví dụ theo thứ tự.` },
    { label: 'Từ vựng', score: score(lengthRatio * (0.45 + 0.55 * range)), note: `Tìm thấy ${distinct.size} dạng từ khác nhau. Chọn cụm từ phù hợp chủ đề và ngữ cảnh.` },
    { label: 'Ngữ pháp và cách dùng', score: score(lengthRatio * Math.max(0.25, 1 - corrections.length * 0.12)), note: corrections.length ? 'Sửa các cụm được đánh dấu, sau đó tự đọc lại cả câu.' : `Rà lại thì, hòa hợp chủ vị và dấu câu${task.model ? ' bằng bài mẫu' : ''}.` },
  ];
  const languageScore = criteria.reduce((sum, criterion) => sum + criterion.score, 0) / criteria.length;
  const speech = skill === 'speaking' && metrics && words.length ? evaluateSpeech(metrics, task.minimum) : undefined;
  const pronunciation = speech?.pronunciation;
  let totalScore = speech ? languageScore * .75 + speech.score * .25 : languageScore;
  if (speech && pronunciation) {
    const intonation = pronunciation.intonation?.score ?? languageScore;
    totalScore = languageScore * .55 + speech.score * .15 + pronunciation.score * .20 + intonation * .10;
  }
  return {
    id: task.id, words: words.length, minimum: task.minimum, score: oneDecimal(totalScore),
    criteria, corrections, reviewCues: task.cues.length ? reviewCues : [], tips: task.tips, model: task.model, response: text, speech,
  };
}

export function studySuggestion(tag: string) {
  const key = tag.toLowerCase();
  if (/từ vựng|vocab|ngữ cảnh/.test(key)) return 'Đọc cả câu chứa từ và câu kế bên. Đoán nghĩa trước khi xem lựa chọn.';
  if (/quy chiếu|reference/.test(key)) return 'Tìm danh từ đứng trước đại từ và kiểm tra xem số ít, số nhiều có khớp không.';
  if (/suy luận|infer|thái độ|attitude|mục đích|purpose/.test(key)) return 'Gạch chân hai tín hiệu về thái độ hoặc mục đích. Loại phương án đòi hỏi giả định ngoài bài.';
  if (/ý chính|main|gist/.test(key)) return 'Tóm tắt thông điệp toàn đoạn bằng một câu rồi tìm lựa chọn bao quát nhất.';
  if (/số|time|number|detail|chi tiết/.test(key)) return 'Ghi lại dữ kiện theo đúng đối tượng. Chú ý các dấu hiệu sửa thông tin như actually, instead và however.';
  return 'Tìm bằng chứng trong bài, viết lại bằng từ của mình, rồi so từng phương án với bằng chứng đó.';
}
