import type { FullExamSummary } from '../content/account';
import { skills, type ExamSummary, type Skill, type VstepTarget } from '../content/types';
import { compareVstepTarget, fullExamResult } from './vstep-score';

const dayMs = 86_400_000;
const calendar = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric', day: 'numeric' });
const monday = Date.UTC(2024, 0, 1) / dayMs;

export function vietnamDay(timestamp: number) {
  const parts = calendar.formatToParts(timestamp);
  const part = (key: string) => Number(parts.find(({ type }) => type === key)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / dayMs;
}

export const roadmapDate = (day: number) => new Date(day * dayMs);

type Exercise = { title: string; task: string; minutes: number };
const exercises: Record<VstepTarget, Record<Skill, Exercise>> = {
  B1: {
    listening: { title: 'Bắt đúng thông tin trực tiếp', minutes: 45, task: 'Đọc trước câu hỏi. Khi nghe, ghi lại 5 chi tiết về người, nơi, giờ hoặc giá. Sau khi nộp, mở bản chép và tìm câu chứa đáp án của 3 câu bạn chưa chắc.' },
    reading: { title: 'Tìm chi tiết và ý chính', minutes: 60, task: 'Tóm tắt ý chính mỗi bài đọc trong một câu. Với 5 câu hỏi chi tiết, gạch bằng chứng trong bài rồi so lại với lời giải.' },
    writing: { title: 'Viết đủ ý và đủ số từ', minutes: 60, task: 'Gạch từng yêu cầu của thư hoặc email (120 từ) và lập dàn ý cho bài luận (250 từ). Viết đủ hai bài rồi rà thì động từ và các ý còn thiếu.' },
    speaking: { title: 'Trả lời rồi thêm lý do', minutes: 20, task: 'Ghi âm đủ 3 phần. Mỗi câu trả lời mở đầu bằng ý chính, sau đó thêm một lý do hoặc ví dụ. Nghe lại và thu lại một câu còn quá ngắn.' },
  },
  B2: {
    listening: { title: 'Theo dõi chỗ đổi ý và từ diễn đạt lại', minutes: 45, task: 'Nghe một lượt trước khi xem bản chép. Đánh dấu 3 tín hiệu đổi ý như actually, instead hoặc however. Tìm cụm từ trong bài tương đương với 3 đáp án.' },
    reading: { title: 'Giải câu suy luận bằng bằng chứng', minutes: 60, task: 'Dành khoảng 15 phút cho mỗi bài đọc. Sau khi nộp, chọn 3 câu suy luận và ghi một câu bằng chứng cho mỗi đáp án đúng.' },
    writing: { title: 'Phát triển luận điểm bằng ví dụ', minutes: 65, task: 'Dành khoảng 20 phút cho thư và 40 phút cho bài luận. Viết hai đoạn thân bài, mỗi đoạn có luận điểm, giải thích và ví dụ. Sửa 2 câu theo nhận xét sau khi nộp.' },
    speaking: { title: 'Bảo vệ lựa chọn và phát triển chủ đề', minutes: 25, task: 'Ghi âm đủ 3 phần. Ở phần 2, nêu lựa chọn của bạn và lý do hai phương án còn lại kém phù hợp. Ở phần 3, thêm ví dụ cụ thể và nghe lại các chỗ ngắt giữa câu.' },
  },
  C1: {
    listening: { title: 'Suy ra thái độ và hàm ý', minutes: 50, task: 'Nghe một lượt và ghi ngắn lập trường của từng người nói. Sau khi nộp, tìm bằng chứng cho 3 câu về hàm ý hoặc thái độ và chỉ ra từ nào khiến một đáp án nhiễu sai.' },
    reading: { title: 'Tách lập luận khỏi dẫn chứng', minutes: 65, task: 'Làm đủ 4 bài đọc, ghi vai trò từng đoạn bằng vài từ. Chọn 3 đáp án nhiễu và chỉ ra chi tiết bị phóng đại hoặc mâu thuẫn với bài.' },
    writing: { title: 'Viết lập luận có phản biện', minutes: 70, task: 'Viết đủ thư và bài luận. Trong bài luận, trình bày một phản biện hợp lý và giải thích vì sao bạn vẫn giữ hoặc điều chỉnh lập trường. Khi sửa, kiểm tra tính mạch lạc và cách dùng từ.' },
    speaking: { title: 'Nói có lập trường, trọng âm và ngữ điệu', minutes: 30, task: 'Ghi âm đủ 3 phần. Đưa một ý phản biện vào phần 3, rồi chấm phát âm cho một đoạn. Luyện lại các từ được đánh dấu và thu lại đoạn với trọng âm câu rõ hơn.' },
  },
};

export function buildRoadmap(catalog: ExamSummary[], runs: FullExamSummary[], target: VstepTarget, today: number) {
  const recent = runs.flatMap((run) => {
    const result = fullExamResult(run.scores);
    return result ? [{ run, result }] : [];
  }).slice(0, 3);
  const latest = recent[0];
  const weight = recent.reduce((total, _, i) => total + 3 - i, 0);
  const ranking = skills.map((skill, index) => ({
    skill,
    score: weight ? recent.reduce((sum, { result }, i) => sum + result.parts[index].score * (3 - i), 0) / weight : undefined,
    latest: latest?.result.parts[index].score,
  })).sort((a, b) => (a.score ?? 0) - (b.score ?? 0) || (a.latest ?? 0) - (b.latest ?? 0));
  const priorities = ranking.map(({ skill }) => skill);
  const balanced = ranking[0].score === ranking[3].score;
  const anchor = Math.min(today, latest ? vietnamDay(Date.parse(latest.run.date)) : monday);
  const cycle = Math.floor((today - anchor) / 7);
  const firstDay = anchor + cycle * 7;
  const pattern = balanced ? [0, 1, 2, 3, 0, 1, 2] : [0, 1, 0, 2, 1, 3, 0];
  const tested = new Map<number, number>();
  runs.forEach(({ examId, date }) => {
    if (!tested.has(examId)) tested.set(examId, Date.parse(date));
  });
  const fresh = catalog.filter(({ id }) => !tested.has(id));
  const bank = fresh.length >= 7 ? fresh : [...catalog].sort((a, b) => (tested.get(a.id) ?? 0) - (tested.get(b.id) ?? 0));
  const days = bank.length ? pattern.map((rank, index) => {
    const skill = priorities[(rank + (balanced ? cycle : 0)) % skills.length];
    const exam = bank[(cycle * 7 + index) % bank.length];
    return { day: firstDay + index, skill, exam, ...exercises[target][skill] };
  }) : [];
  const nextMock = bank.find(({ id }) => !days.some(({ exam }) => exam.id === id)) ?? bank[0];

  return { recent, ranking, balanced, days, nextMock, latest, comparison: latest && compareVstepTarget(latest.result, target) };
}
