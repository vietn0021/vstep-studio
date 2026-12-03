import { ArrowLeft, BookOpen, CheckCircle2, CircleAlert, ClipboardCheck, Lightbulb, RotateCcw, Shuffle, Waves } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExamSkill, Grade } from '../content/types';
import PronunciationFeedback from './PronunciationFeedback';
import SemanticReview from './SemanticReview';
import { alphabet, formatScore, skillNames } from './study';

type Props = { exercise: ExamSkill; grade: Grade; recordings: Record<string, Blob>; fullExamReview?: boolean; focusId?: string; backLabel?: string; onBack: () => void; onRetry: () => void; onNext?: () => void };

export default function Results({ exercise, grade, recordings, fullExamReview, focusId, backLabel, onBack, onRetry, onNext }: Props) {
  const [filter, setFilter] = useState<'missed' | 'all'>('missed');
  useEffect(() => {
    if (!focusId) return;
    const selected = document.getElementById(`review-${focusId}`);
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'start' });
  }, [focusId]);
  const { skill, exam } = exercise;
  const audioGraded = grade.kind === 'open' ? grade.items.filter((item) => item.speech).length : 0;
  const pronunciationGraded = grade.kind === 'open' ? grade.items.filter((item) => item.speech?.pronunciation).length : 0;
  const wrong = grade.kind === 'objective' ? grade.items.filter(({ given, answer }) => given !== answer) : [];
  const suggestions = new Map<string, { study: string; count: number }>();
  for (const item of wrong) {
    const previous = suggestions.get(item.tag);
    suggestions.set(item.tag, { study: item.study, count: (previous?.count ?? 0) + 1 });
  }
  const priority = [...suggestions.entries()].sort(([, a], [, b]) => b.count - a.count).slice(0, 3);

  return <section className="work-stack" aria-labelledby="result-title">
    <button type="button" className="work-back" onClick={onBack}><ArrowLeft size={18} /> {backLabel ?? (fullExamReview ? 'Kết quả trọn bộ' : 'Quay lại')}</button>
    <header className="work-panel work-result-summary">
      <div className="work-score"><strong>{formatScore(grade.score)}</strong><span>/ 10</span></div>
      <div><h1 id="result-title">Kết quả luyện {skillNames[skill].toLowerCase()}</h1>
        <p>{exam.title} · {grade.kind === 'objective' ? `${grade.correct}/${grade.total} câu đúng` : 'Điểm luyện tập ước tính theo bài làm'}</p>
        {grade.kind === 'open' && <p className="work-muted">{skill === 'speaking' ? pronunciationGraded ? `${pronunciationGraded}/${grade.items.length} phần đã chấm phát âm từ bản ghi.` : audioGraded ? `${audioGraded}/${grade.items.length} phần có điểm nhịp nói. Dùng nút Chấm phát âm và ngữ điệu để nhận phản hồi theo từ.` : 'Điểm dựa trên bản chép. Phân tích bản ghi để chấm thêm cách nói.' : 'Nhận xét kiểm tra độ dài, tổ chức ý và một số lỗi thường gặp. Dùng phân tích AI để đối chiếu nội dung từng bài.'}</p>}
      </div>
      {!fullExamReview && <div className="work-actions"><button type="button" className="work-button work-secondary" onClick={onRetry}><RotateCcw size={17} /> Làm lại</button>{onNext && <button type="button" className="work-button" onClick={onNext}><Shuffle size={17} /> Đổi đề</button>}</div>}
    </header>
    <section className="work-panel work-recommendations" aria-labelledby="study-next">
      <h2 id="study-next"><Lightbulb size={22} /> Ôn theo kết quả</h2>
      {priority.length > 0 ? <ul>{priority.map(([tag, { study, count }]) => <li key={tag}><strong>{tag} · {count} câu</strong><p>{study}</p></li>)}</ul>
        : <p>{grade.kind === 'objective' ? 'Bạn đã trả lời đúng tất cả câu hỏi. Thử một đề khác để luyện thêm chủ đề.' : 'Sửa các cụm được đánh dấu, bổ sung ví dụ cho các ý còn thiếu và đối chiếu bài mẫu trước lần luyện tiếp theo.'}</p>}
      <a className="work-button work-secondary" href={`#theory-${skill}`}><BookOpen size={17} /> Mở lý thuyết kỹ năng {skillNames[skill].toLowerCase()}</a>
    </section>
    {grade.kind === 'objective' && 'groups' in exercise && <section className="work-panel work-review" aria-labelledby="answer-review">
      <div className="work-review-head"><h2 id="answer-review"><ClipboardCheck size={22} /> Chi tiết đáp án</h2>
        <div className="work-actions"><button className={`work-button ${filter === 'missed' ? '' : 'work-secondary'}`} aria-pressed={filter === 'missed'} onClick={() => setFilter('missed')}>Cần ôn ({wrong.length})</button><button className={`work-button ${filter === 'all' ? '' : 'work-secondary'}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Tất cả</button></div>
      </div>
      {filter === 'missed' && !wrong.length && <p className="work-muted">Không có câu sai hoặc bỏ trống.</p>}
      {exercise.groups.flatMap((group) => group.questions.map((question) => ({ question, audio: group.audio }))).map(({ question, audio }, index) => {
        const item = grade.items.find(({ id }) => id === question.id);
        if (!item) return null;
        const right = item.answer === item.given;
        if (right && filter === 'missed') return null;
        return <article key={question.id} id={`review-${question.id}`} tabIndex={focusId === question.id ? -1 : undefined} className={`work-review-item ${right ? 'work-right' : 'work-wrong'}`}>
          <h3>{right ? <CheckCircle2 size={19} /> : <CircleAlert size={19} />} Câu {index + 1} <span lang="en">{question.prompt}</span></h3>
          <dl className="work-review-answers"><div><dt>Bạn chọn</dt><dd lang={item.given === null ? 'vi' : 'en'}>{item.given === null ? 'Bỏ trống' : `${alphabet[item.given]}. ${question.options[item.given]}`}</dd></div><div><dt>Đáp án đúng</dt><dd lang="en">{alphabet[item.answer]}. {question.options[item.answer]}</dd></div></dl>
          {item.explanation && <p>{item.explanation}</p>}
          {!right && <p className="work-remediation"><strong>Cách sửa</strong> {item.study}</p>}
          {(audio || grade.transcripts[item.groupId]) && <details className="work-cues"><summary>{grade.transcripts[item.groupId] ? 'Nghe lại và xem bản chép' : 'Nghe lại đoạn này'}</summary>{audio && <audio controls preload="none" src={audio} aria-label={`Nghe lại đoạn chứa câu ${index + 1}`} />}{grade.transcripts[item.groupId] && <p className="work-prose" lang="en">{grade.transcripts[item.groupId]}</p>}</details>}
        </article>;
      })}
    </section>}
    {grade.kind === 'open' && 'tasks' in exercise && grade.items.map((item) => {
      const task = exercise.tasks.find(({ id }) => id === item.id);
      if (!task) return null;
      return <article className="work-panel work-open-review" key={item.id} id={`review-${item.id}`} tabIndex={focusId === item.id ? -1 : undefined}>
        <header className="work-review-head"><h2>{task.title}</h2><span className="work-tag">{item.words}/{item.minimum} từ</span></header>
        <div className="work-criteria">{item.criteria.map((criterion) => <div key={criterion.label}><h3>{criterion.label} <span>{formatScore(criterion.score)}/10</span></h3><p>{criterion.note}</p></div>)}</div>
        {item.speech && <section className="work-speaking-review" aria-label="Điểm nhịp nói">
          <h3><Waves size={19} /> Điểm nhịp nói <span>{formatScore(item.speech.score)}/10</span></h3>
          <dl><div><dt>Thời lượng</dt><dd>{formatScore(item.speech.duration)} giây</dd></div><div><dt>Tốc độ chép được</dt><dd>{item.speech.wordsPerMinute} từ/phút</dd></div><div><dt>Ngắt dài nhất</dt><dd>{formatScore(item.speech.longestPause)} giây</dd></div></dl>
          <ul>{item.speech.advice.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </section>}
        {item.speech?.pronunciation && <PronunciationFeedback review={item.speech.pronunciation} recording={recordings[item.id]} />}
        <h3>Sửa lỗi cụ thể</h3>
        {item.corrections.length ? <ul className="work-corrections">{item.corrections.map((correction) => <li key={`${correction.original}-${correction.lesson}`}><div lang="en"><del>{correction.original}</del> <ins>{correction.revision}</ins></div><p>{correction.lesson}</p></li>)}</ul> : <p className="work-muted">Chưa phát hiện lỗi trong các mẫu câu được kiểm tra.</p>}
        {item.reviewCues.length > 0 && <><h3>Ý cần kiểm tra lại</h3><ul lang="en">{item.reviewCues.map((cue) => <li key={cue}>{cue}</li>)}</ul></>}
        {item.tips.length > 0 && <><h3>Cách chỉnh bài</h3><ul>{item.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></>}
        {item.response?.trim() && <><details className="work-cues"><summary>Xem lại bài của bạn</summary><div className="work-prose" lang="en">{item.response}</div></details><SemanticReview response={item.response} cues={task.cues} /></>}
        {item.model && <details className="work-cues"><summary><BookOpen size={17} /> Xem bài mẫu</summary><div className="work-prose" lang="en">{item.model}</div></details>}
      </article>;
    })}
  </section>;
}
