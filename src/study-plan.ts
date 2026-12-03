import type { Grade, PronunciationWord, Skill } from '../content/types';

type Drill = { title: string; evidence: string; action: string; theory: string; review?: { id: string; label: string } };

export function studyDrill(skill: Skill, grade: Grade): Drill {
  const theory = `#theory-${skill}`;
  if (grade.kind === 'objective') {
    const missed = grade.items.flatMap((item, index) => item.given !== item.answer ? [{ ...item, number: index + 1 }] : []);
    const wrong = missed.filter(({ given }) => given !== null);
    if (!missed.length) return {
      title: 'Giữ độ ổn định dưới áp lực thời gian',
      evidence: `Bạn đã làm đúng ${grade.correct}/${grade.total} câu.`,
      action: skill === 'listening' ? 'Thử một phần Nghe ở đề khác, phát một lượt rồi tóm tắt mỗi đoạn bằng một câu.' : 'Làm một bài đọc ở đề khác trong 15 phút và đánh dấu bằng chứng cho mỗi đáp án suy luận.',
      theory,
    };
    if (!wrong.length) {
      const sample = missed.slice(0, 3);
      return {
        title: 'Làm lại những câu bỏ trống',
        evidence: `${missed.length} câu bỏ trống. Bắt đầu từ câu ${sample.map(({ number }) => number).join(', ')}.`,
        action: skill === 'listening' ? 'Đọc trước ba câu, gạch từ khóa, rồi phát từng đoạn một lần. Sau đó mở bản chép để đối chiếu.' : 'Dành tối đa 90 giây cho mỗi câu. Đánh dấu từ khóa, tìm câu chứa bằng chứng rồi mới xem đáp án.',
        theory, review: { id: sample[0].id, label: `Mở câu ${sample[0].number}` },
      };
    }
    const groups = new Map<string, typeof wrong>();
    for (const item of wrong) {
      const group = groups.get(item.tag) ?? [];
      group.push(item);
      groups.set(item.tag, group);
    }
    const [tag, examples] = [...groups].sort(([, left], [, right]) => right.length - left.length)[0];
    const [first] = examples;
    const sample = examples.slice(0, 3).map(({ number }) => number).join(', ');
    return {
      title: `Luyện dạng ${tag.toLocaleLowerCase('vi-VN')}`,
      evidence: `${examples.length} câu sai dạng này. Làm lại câu ${sample}.`,
      action: first.study + (skill === 'listening' ? ' Sau khi chọn lại, mở bản chép và khoanh cụm từ quyết định đáp án.' : ' Với mỗi câu, ghi lại một dòng trong bài làm bằng chứng cho lựa chọn của bạn.'),
      theory, review: { id: first.id, label: `Mở câu ${first.number}` },
    };
  }

  const writing = skill === 'writing';
  const task = grade.items.reduce<typeof grade.items[number] | undefined>((weak, item) => {
    if (!weak || item.score < weak.score || (writing && item.score === weak.score && item.minimum > weak.minimum)) return item;
    return weak;
  }, undefined);
  if (!task) return { title: 'Làm một bài có chấm điểm', evidence: 'Chưa có nhận xét chi tiết cho bài này.', action: 'Làm lại kỹ năng và nộp đủ các phần để nhận gợi ý theo lỗi.', theory };
  const number = grade.items.indexOf(task) + 1;
  const part = writing ? `Bài viết ${number}` : `Phần Nói ${number}`;
  const review = { id: task.id, label: `Mở ${part.toLocaleLowerCase('vi-VN')}` };
  const base = { theory, review };

  if (task.words < task.minimum * .75) return {
    ...base, title: writing ? 'Viết đủ ý và đạt số từ' : 'Mở rộng câu trả lời',
    evidence: `${part} có ${task.words}/${task.minimum} từ ${writing ? 'tối thiểu' : 'theo mốc luyện tập'}.`,
    action: writing
      ? number === 1 ? 'Viết lại email theo 3 đoạn: lý do viết, thông tin hoặc yêu cầu chính, lời kết. Đối chiếu đủ các ý trong đề.' : 'Viết lại bài luận với mở bài nêu quan điểm, hai đoạn thân bài có lý do và ví dụ, rồi kết luận. Kiểm tra đủ 250 từ.'
      : 'Ghi âm 1 phút. Với mỗi câu hỏi, nói câu trả lời trực tiếp, thêm một lý do và một ví dụ. Chép lời để xem còn thiếu ý nào.',
  };

  const pronunciation = task.speech?.pronunciation;
  const word = pronunciation?.words.reduce<PronunciationWord | undefined>((lowest, item) => !lowest || item.score < lowest.score ? item : lowest, undefined);
  if (word && word.score <= 6.5) return {
    ...base, title: 'Nghe mẫu và ghi âm lại từ cần sửa',
    evidence: `${part} đánh dấu từ “${word.word}”${word.expected ? `, chú ý âm /${word.expected.replace(/^\/|\/$/g, '')}/` : ''}.`,
    action: 'Mở đoạn chấm phát âm. Nghe mẫu chậm hai lần, đọc lại từ ba lần, rồi ghi âm cả câu chứa từ đó để so sánh.',
  };
  const correction = task.corrections[0];
  if (correction) return {
    ...base, title: 'Sửa một mẫu câu hay nhầm', theory: '#theory-grammar',
    evidence: `${part} có cụm “${correction.original}”. Mẫu sửa là “${correction.revision}”.`,
    action: `${correction.lesson} Viết lại câu này và đặt thêm hai câu mới theo cùng mẫu.`,
  };
  if (task.speech && (task.speech.score < 7 || (pronunciation?.intonation?.score ?? 10) < 7)) return {
    ...base, title: 'Luyện ngắt cụm và nhấn từ khóa',
    evidence: `${part} có phản hồi cần cải thiện nhịp nói hoặc biến thiên cao độ.`,
    action: `${pronunciation?.intonation?.advice[0] ?? task.speech.advice[0] ?? 'Nghe lại đoạn có khoảng ngắt dài.'} Ghi âm lại cùng đoạn và so sánh.`,
  };
  if (task.reviewCues.length || task.words < task.minimum) return {
    ...base, title: 'Bổ sung ý còn mỏng',
    evidence: task.reviewCues[0] ? `${part} có ý cần tự kiểm tra: ${task.reviewCues[0]}` : `${part} có ${task.words}/${task.minimum} từ.`,
    action: writing ? 'Thêm một câu trả lời trực tiếp cho ý trên và hai câu giải thích hoặc ví dụ. Đọc lại xem ví dụ có hỗ trợ luận điểm không.' : 'Thử trả lời riêng ý trên trong 30–45 giây. Nêu ý, giải thích và đưa một ví dụ cụ thể.',
  };
  const weakest = [...task.criteria].sort((a, b) => a.score - b.score)[0];
  return {
    ...base, title: writing ? 'Viết lại một đoạn và đối chiếu bài mẫu' : 'Nói lại một câu trả lời có ví dụ',
    evidence: weakest ? `${part} · ${weakest.label} (${weakest.score.toLocaleString('vi-VN')}/10).` : part,
    action: task.tips[0] ?? (writing ? 'Viết một đoạn theo thứ tự luận điểm, giải thích, ví dụ rồi đối chiếu với bài mẫu.' : 'Ghi âm lại một lượt và kiểm tra ý chính, lý do và ví dụ.'),
  };
}
