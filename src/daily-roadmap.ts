import { dailyStudyBudget, isDailyStudyMinutes, type FullExamSummary } from '../content/account';
import { calendarDay, vietnamDay } from '../content/calendar';
import { skills, type ExamSummary, type Skill, type VstepTarget } from '../content/types';
import { compareVstepTarget, fullExamResult } from './vstep-score';

const monday = calendarDay('2024-01-01')!;

export type RoadmapSession = { skill: Skill; exam: ExamSummary; minutes: number; title: string; task: string };

type Exercise = { title: string; task: string; quickTask: string };
const exercises: Record<VstepTarget, Record<Skill, Exercise>> = {
  B1: {
    listening: { title: 'Bắt đúng thông tin trực tiếp', task: 'Chọn một đoạn. Đọc trước câu hỏi rồi nghe tìm tên, địa điểm, giờ hoặc giá. Nghe lại một chỗ để kiểm tra đáp án.', quickTask: 'Nghe 20 giây đầu và ghi lại một chi tiết, chẳng hạn tên hoặc giờ.' },
    reading: { title: 'Tìm chi tiết và ý chính', task: 'Đọc một đoạn, viết một câu tóm tắt rồi tìm dòng có bằng chứng cho một câu hỏi chi tiết.', quickTask: 'Đọc vài câu đầu và ghi lại ý chính bằng một cụm từ.' },
    writing: { title: 'Trả lời đủ yêu cầu của đề', task: 'Chọn đề thư hoặc email. Liệt kê các ý phải trả lời rồi viết vài câu cho một ý. Kiểm tra thì động từ trước khi chuyển sang ý tiếp theo.', quickTask: 'Đọc đề thư hoặc email và ghi một ý cần trả lời.' },
    speaking: { title: 'Trả lời rồi thêm lý do', task: 'Chọn một câu hỏi, trả lời thành tiếng trong khoảng một phút. Nêu ý chính, thêm một lý do rồi nghe lại và sửa một câu còn quá ngắn.', quickTask: 'Trả lời một câu hỏi thành tiếng rồi thêm một lý do ngắn.' },
  },
  B2: {
    listening: { title: 'Theo dõi chỗ đổi ý và diễn đạt lại', task: 'Chọn một đoạn hội thoại. Nghe tìm một tín hiệu đổi ý như actually, instead hoặc however. Ghi cụm người nói dùng để diễn đạt ý đúng trong một đáp án.', quickTask: 'Nghe 20 giây rồi ghi một cụm từ mà bạn có thể diễn đạt lại.' },
    reading: { title: 'Giải câu suy luận bằng bằng chứng', task: 'Chọn một câu suy luận. Đọc phần liên quan rồi ghi một chi tiết ủng hộ đáp án và một lý do loại phương án nhiễu.', quickTask: 'Đọc hai câu liên tiếp và viết một điều có thể suy ra.' },
    writing: { title: 'Phát triển luận điểm bằng ví dụ', task: 'Chọn một luận điểm cho đề bài luận. Viết câu chủ đề, lời giải thích và một ví dụ cụ thể. Đọc lại để kiểm tra ví dụ có bám sát luận điểm.', quickTask: 'Viết một câu luận điểm và ghi một ví dụ để củng cố nó.' },
    speaking: { title: 'Bảo vệ lựa chọn và phát triển chủ đề', task: 'Chọn một tình huống ở phần 2. Nói khoảng một phút để nêu lựa chọn và so sánh với một phương án khác. Nghe lại một chỗ ngắt câu.', quickTask: 'Chọn một phương án rồi nói ngắn lý do bạn chọn.' },
  },
  C1: {
    listening: { title: 'Suy ra thái độ và hàm ý', task: 'Chọn một đoạn, ghi lập trường của người nói rồi nghe lại để tìm từ hoặc ngữ điệu làm bằng chứng cho một hàm ý.', quickTask: 'Nghe 20 giây rồi ghi một từ hoặc ngữ điệu bộc lộ thái độ.' },
    reading: { title: 'Tách lập luận khỏi dẫn chứng', task: 'Đọc một đoạn và ghi lại đâu là lập luận, đâu là dẫn chứng. Chọn một phương án nhiễu và chỉ ra chi tiết bị phóng đại hoặc mâu thuẫn với bài.', quickTask: 'Đọc vài câu và phân biệt một nhận định với dẫn chứng đi kèm.' },
    writing: { title: 'Viết lập luận có phản biện', task: 'Chọn một luận điểm và viết vài câu phản biện. Thêm một câu giải thích vì sao bạn giữ hoặc điều chỉnh lập trường.', quickTask: 'Ghi một ý phản biện ngắn cho lập trường của bạn.' },
    speaking: { title: 'Nói có lập trường, trọng âm và ngữ điệu', task: 'Chọn một chủ đề phần 3 và nói khoảng một phút để trình bày lập trường cùng một phản biện. Nghe lại rồi thu lại một câu với trọng âm rõ hơn.', quickTask: 'Nói một câu nêu lập trường rồi lặp lại với trọng âm rõ hơn.' },
  },
};

const weeklyPairs = [[0, 1], [1, 2], [0, 3], [2, 0], [1, 0], [3, 2], [0, 1]] as const;
// Indexed by days until the deadline so the last two sessions cover the two weakest skills.
const deadlinePairs = [[0, 1], [1, 0], [0, 3], [1, 2], [0, 1], [1, 3], [0, 2], [1, 0]] as const;

export function buildRoadmap(catalog: ExamSummary[], runs: FullExamSummary[], target: VstepTarget, today: number, targetDay?: number, dailyMinutes?: number) {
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
  const balanced = ranking.every((entry) => entry.score === ranking[0].score && entry.latest === ranking[0].latest);
  const comparison = latest && compareVstepTarget(latest.result, target);
  const budget = isDailyStudyMinutes(dailyMinutes) ? dailyMinutes : dailyStudyBudget.defaultMinutes;
  const anchor = Math.min(today, latest ? vietnamDay(Date.parse(latest.run.date)) : monday);
  const cycle = Math.floor((today - anchor) / 7);
  const firstDay = anchor + cycle * 7;
  const tested = new Map<number, number>();
  runs.forEach(({ examId, date }) => {
    if (!tested.has(examId)) tested.set(examId, Date.parse(date));
  });
  const fresh = catalog.filter(({ id }) => !tested.has(id));
  const bank = fresh.length >= 7 ? fresh : [...catalog].sort((a, b) => (tested.get(a.id) ?? 0) - (tested.get(b.id) ?? 0));
  const weekLength = targetDay !== undefined && targetDay >= today ? Math.min(7, targetDay - firstDay + 1) : 7;

  function session(skill: Skill, exam: ExamSummary, minutes: number): RoadmapSession {
    const exercise = exercises[target][skill];
    const repeat = minutes >= 20 ? ' Nếu còn thời gian, lặp lại với phần khác của đề và ghi lỗi cần sửa.' : '';
    return {
      skill, exam, minutes, title: exercise.title,
      task: minutes <= 5 ? exercise.quickTask : exercise.task + repeat,
    };
  }

  const days = bank.length ? Array.from({ length: weekLength }, (_, index) => {
    const day = firstDay + index;
    const remaining = targetDay === undefined ? Infinity : targetDay - day;
    const urgent = !balanced && (comparison?.missing ?? 0) > 0 && remaining >= 0 && remaining < deadlinePairs.length;
    const rotation = (index + cycle) % skills.length;
    const [primary, secondary] = balanced ? [rotation, (rotation + 2) % skills.length]
      : urgent ? deadlinePairs[remaining] : weeklyPairs[index];
    const share = urgent ? 0.75 : balanced ? 0.6 : 2 / 3;
    const primaryMinutes = Math.min(budget - 1, Math.round(budget * share));
    const exam = bank[(cycle * 7 + index) % bank.length];
    return { day, primary: session(priorities[primary], exam, primaryMinutes), secondary: session(priorities[secondary], exam, budget - primaryMinutes) };
  }) : [];
  const nextMock = bank.find(({ id }) => !days.some(({ primary }) => primary.exam.id === id)) ?? bank[0];

  return { recent, ranking, balanced, days, nextMock, latest, comparison };
}
