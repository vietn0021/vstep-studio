import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Clock3, Download, FileCheck2, Headphones, Lightbulb, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AccountGradeSync, ExamSkill, Grade, Skill, SpeechMetrics, StudyGrade, StudyMode } from '../content/types';
import ExamListeningPlayer from './ExamListeningPlayer';
import Recorder from './Recorder';
import Results from './Results';
import { alphabet, fromStorage, skillNames, studyRequest, toStorage, wordCount, type Answers } from './study';

const questionLengths = { listening: 35, reading: 40, writing: 2, speaking: 3 };
const suggestedMinutes = { writing: [20, 40], speaking: [3, 4, 5] };
const examDirections: Record<Skill, string> = {
  listening: '35 câu trong 3 phần. Lời dẫn tiếng Anh báo phần và nhóm câu. Các đoạn trong mỗi phần tự nối tiếp và chỉ phát một lượt.',
  reading: '4 bài đọc, 40 câu. Bạn có thể chuyển bài và sửa đáp án trong thời gian làm bài.',
  writing: '2 bài trong 60 phút. Dành khoảng 20 phút viết thư hoặc email và 40 phút viết luận.',
  speaking: '3 phần trong 12 phút. Dành khoảng 3 phút tương tác, 4 phút chọn giải pháp và 5 phút phát triển chủ đề.',
};

function ListeningAudio({ source, label }: { source?: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="work-listening">
    <Headphones size={24} />
    <div><strong>Đoạn nghe</strong><p>Đọc câu hỏi trước khi bấm phát.</p></div>
    {source && <audio preload="none" controls src={source} aria-label={`Âm thanh ${label}`} onError={() => setFailed(true)} />}
    {source && !failed && <a className="work-audio-download" href={source} download aria-label="Tải đoạn nghe" title="Tải đoạn nghe"><Download size={18} /></a>}
    {failed && <p className="work-error" role="alert">Tệp âm thanh chưa tải được. <a href={source} target="_blank" rel="noreferrer">Mở tệp âm thanh</a></p>}
  </div>;
}

function Timer({ deadline, onExpire }: { deadline: number; onExpire: (expired: true) => void }) {
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) {
        window.clearInterval(timer);
        onExpire(true);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [deadline, onExpire]);
  const formatted = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  return <div className={`work-timer${seconds <= 60 ? ' work-timer-low' : ''}`}><Clock3 size={18} /><span aria-label={`Thời gian còn lại ${formatted}`}>{seconds ? formatted : 'Hết giờ'}</span></div>;
}

type Checkpoint = { draft: Answers; speech: Record<string, SpeechMetrics>; active: number; deadline?: number; completedParts: number[]; interruptedPart: number | null };
type Props = { examId: number; skill: Skill; userId?: string; mode: StudyMode; fullExamId?: string; previousGrade?: Grade; previousRecordings?: Record<string, Blob>; focusId?: string; backLabel?: string; onBack: () => void; onSubmit: (grade: Grade, accountSync?: AccountGradeSync, recordings?: Record<string, Blob>) => void; onRetry: () => void; onNext?: () => void };

export default function Practice({ examId, skill, userId, mode, fullExamId, previousGrade, previousRecordings, focusId, backLabel, onBack, onSubmit, onRetry, onNext }: Props) {
  const examMode = mode === 'exam';
  const listeningExam = examMode && skill === 'listening';
  const draftKey = userId ? `vstep.draft.${userId}.${examId}.${skill}` : `vstep.draft.${examId}.${skill}`;
  const checkpointKey = `vstep.full-draft.${userId ?? 'guest'}.${fullExamId}.${skill}`;
  const [checkpoint] = useState(() => fullExamId && !previousGrade ? fromStorage<Checkpoint | null>(checkpointKey, null) : null);
  const [draft, setDraft] = useState<Answers>(() => checkpoint?.draft ?? (previousGrade || examMode ? {} : fromStorage(draftKey, {})));
  const [exercise, setExercise] = useState<ExamSkill>();
  const [grade, setGrade] = useState(previousGrade);
  const [active, setActive] = useState(checkpoint?.active ?? 0);
  const [recordings, setRecordings] = useState<Record<string, Blob>>(previousRecordings ?? {});
  const [speech, setSpeech] = useState<Record<string, SpeechMetrics>>(() => checkpoint?.speech ?? (previousGrade || examMode ? {} : fromStorage(`${draftKey}.speech`, {})));
  const [deadline, setDeadline] = useState(checkpoint?.deadline);
  const [expired, setExpired] = useState(() => Boolean(checkpoint?.deadline && checkpoint.deadline <= Date.now()));
  const [playingPart, setPlayingPart] = useState(false);
  const [completedParts, setCompletedParts] = useState<number[]>(() => checkpoint ? [...new Set([...checkpoint.completedParts, ...(checkpoint.interruptedPart === null ? [] : [checkpoint.interruptedPart])])] : []);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [pronouncing, setPronouncing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [draftStored, setDraftStored] = useState(true);
  const top = useRef<HTMLDivElement>(null);
  const submitController = useRef<AbortController | null>(null);
  const autoSubmitted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    studyRequest<ExamSkill>(`?exam=${examId}&skill=${skill}`, { signal: controller.signal }).then(setExercise).catch((error: Error) => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [examId, skill, loading]);

  useEffect(() => () => submitController.current?.abort(), []);

  useEffect(() => {
    if (!grade && !examMode) toStorage(`${draftKey}.speech`, speech);
  }, [draftKey, examMode, grade, speech]);

  useEffect(() => {
    if (fullExamId && deadline && !grade) toStorage(checkpointKey, { draft, speech, active, deadline, completedParts, interruptedPart: playingPart ? active : checkpoint?.interruptedPart ?? null } satisfies Checkpoint);
  }, [fullExamId, checkpointKey, deadline, grade, draft, speech, active, completedParts, playingPart, checkpoint]);

  function changeAnswer(id: string, value: string | number) {
    const next = { ...draft, [id]: value };
    setDraft(next);
    setConfirm(false);
    if (!examMode) setDraftStored(toStorage(draftKey, next));
    if (speech[id]?.pronunciation && value !== draft[id]) {
      setSpeech((current) => ({ ...current, [id]: { ...current[id], pronunciation: undefined } }));
    }
  }

  function clearSpeech(id: string) {
    setSpeech((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  }

  function selectStep(index: number) {
    setActive(index);
    top.current?.scrollIntoView({ block: 'start' });
  }

  async function submit() {
    if (saving) return;
    setSaving(true);
    setSubmitError('');
    const controller = new AbortController();
    submitController.current = controller;
    try {
      const { accountSync, ...result } = await studyRequest<StudyGrade>('', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({
          exam: examId, skill, mode, fullExamId, answers: draft,
          ...(skill === 'speaking' ? { speech: Object.fromEntries(Object.entries(speech).filter(([id]) => String(draft[id] ?? '').trim())) } : {}),
        }),
      });
      setGrade(result);
      if (!examMode) {
        toStorage(draftKey, {});
        toStorage(`${draftKey}.speech`, {});
      }
      if (fullExamId) toStorage(checkpointKey, null);
      onSubmit(result, accountSync, recordings);
      window.scrollTo(0, 0);
    } catch (error) {
      if (!controller.signal.aborted) setSubmitError(error instanceof Error ? error.message : 'Không nộp được bài.');
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  useEffect(() => {
    if (exercise && expired && skill !== 'speaking' && !grade && !saving && !autoSubmitted.current) {
      autoSubmitted.current = true;
      void submit();
    }
  });

  if (loadError) return <div className="work-panel work-empty"><p className="work-error" role="alert">{loadError}</p><div className="work-actions"><button className="work-button work-secondary" onClick={onBack}><ArrowLeft size={17} /> Quay lại</button><button className="work-button" onClick={() => { setLoadError(''); setLoading((value) => value + 1); }}><RefreshCw size={17} /> Thử lại</button></div></div>;
  if (!exercise) return <div className="work-panel work-empty" role="status">Đang tải bài luyện…</div>;
  if (grade) return <Results exercise={exercise} grade={grade} recordings={recordings} fullExamReview={Boolean(fullExamId)} focusId={focusId} backLabel={backLabel} onBack={onBack} onRetry={onRetry} onNext={onNext} />;
  if (examMode && !deadline) return <section className="work-stack" aria-labelledby="exam-ready">
    {!fullExamId && <button type="button" className="work-back" onClick={onBack}><ArrowLeft size={18} /> {backLabel ?? 'Ngân hàng đề'}</button>}
    <div className="work-panel work-exam-ready">
      <div className="work-heading-icon"><Clock3 size={23} /></div>
      <h1 id="exam-ready">Thi thử {skillNames[skill].toLowerCase()} · {exercise.exam.title}</h1>
      <p>{examDirections[skill]}</p>
      <p className="work-muted">Đồng hồ bắt đầu khi bạn mở đề. Kết quả và lời giải hiện sau khi nộp.</p>
      <button type="button" className="work-button" onClick={() => setDeadline(Date.now() + exercise.minutes * 60_000)}><Clock3 size={17} /> Bắt đầu thi thử</button>
    </div>
  </section>;

  const objective = 'groups' in exercise;
  const groups = objective ? exercise.groups : [];
  const parts = listeningExam ? [groups.slice(0, 8), groups.slice(8, 11), groups.slice(11)] : groups.map((entry) => [entry]);
  const tasks = objective ? [] : exercise.tasks;
  const visibleGroups = parts[active] ?? [];
  const group = visibleGroups[0];
  const task = tasks[active];
  const ids = objective ? groups.flatMap(({ questions }) => questions.map(({ id }) => id)) : tasks.map(({ id }) => id);
  const filled = ids.filter((id) => typeof draft[id] === 'number' || String(draft[id] ?? '').trim()).length;
  const stepCount = objective ? parts.length : tasks.length;
  const startingQuestion = parts.slice(0, active).flat().reduce((count, entry) => count + entry.questions.length, 0);
  let lastQuestion = startingQuestion;
  const listeningClips = listeningExam ? visibleGroups.map(({ audio, questions }) => {
    const firstQuestion = lastQuestion + 1;
    lastQuestion += questions.length;
    return { source: audio ?? '', firstQuestion, lastQuestion };
  }) : [];
  const choicesLocked = saving || (expired && skill !== 'speaking');
  const canOpenStep = (index: number) => !choicesLocked && (!listeningExam || (!playingPart && (index === 0 || completedParts.includes(index - 1))));
  const requiredCues = task && ((skill === 'writing' && active === 0) || (skill === 'speaking' && active > 0));

  return <div className="work-stack" ref={top}>
    {!fullExamId && <button type="button" className="work-back" onClick={onBack}><ArrowLeft size={18} /> {backLabel ?? 'Ngân hàng đề'}</button>}
    <header className="work-heading work-practice-heading">
      <div className="work-heading-icon">{skill === 'listening' ? <Headphones /> : <BookOpen />}</div>
      <div><h1>{exercise.exam.title} · {skillNames[skill]}</h1><p>{exercise.exam.topic} <span aria-hidden="true">·</span> {exercise.minutes} phút <span aria-hidden="true">·</span> {questionLengths[skill]} {objective ? 'câu hỏi' : 'phần'}</p></div>
      {deadline ? <Timer deadline={deadline} onExpire={setExpired} /> : <span className="work-tag">Luyện tập</span>}
    </header>
    {expired && <p className="work-message" role="status">{skill === 'speaking' ? 'Đã hết giờ nói. Bạn có thể chép lời và chấm các bản ghi đã thu trước khi nộp.' : 'Đã hết giờ. Bài thi thử được nộp với các câu trả lời hiện tại.'}</p>}
    <nav className="work-steps work-panel" aria-label="Đi tới phần trong bài">
      <div className="work-step-list">{Array.from({ length: stepCount }, (_, index) => {
        const answered = objective ? parts[index].every(({ questions }) => questions.every(({ id }) => typeof draft[id] === 'number')) : Boolean(String(draft[tasks[index].id] ?? '').trim());
        return <button className={answered ? 'work-step-done' : undefined} type="button" aria-current={active === index ? 'step' : undefined} key={index} disabled={index !== active && !canOpenStep(index)} onClick={() => selectStep(index)} aria-label={`${listeningExam ? 'Phần' : 'Đoạn'} ${index + 1}${answered ? ', đã hoàn thành' : ''}`}>
          {index + 1}{answered && <Check size={12} aria-hidden="true" />}
        </button>;
      })}</div>
      <div className="work-step-status">Đã làm <strong>{filled}/{ids.length}</strong></div>
    </nav>
    {group && <div className={skill === 'reading' ? 'work-reader' : 'work-stack'}>
      {skill === 'reading' && <section className="work-panel work-passage" tabIndex={0} aria-label="Bài đọc"><h2>{group.title}</h2><div className="work-prose" lang="en">{group.text}</div></section>}
      <section className="work-panel work-questions" aria-label="Câu hỏi">
        {skill === 'listening' && (listeningExam ? <><h2>Phần {active + 1} · Câu {startingQuestion + 1}–{lastQuestion}</h2>
          {!expired && <ExamListeningPlayer key={active} part={active + 1} clips={listeningClips} onQuestionJump={(number) => {
            const question = top.current?.querySelector<HTMLElement>(`[data-listening-question="${number}"]`);
            question?.focus({ preventScroll: true });
            question?.scrollIntoView({ block: 'start' });
          }}
            completed={completedParts.includes(active)} interrupted={checkpoint?.interruptedPart === active} onStarted={() => setPlayingPart(true)} onComplete={() => {
              setPlayingPart(false);
              setCompletedParts((done) => done.includes(active) ? done : [...done, active]);
            }} />}
        </> : <><h2>{group.title}</h2><ListeningAudio key={group.id} source={group.audio} label={group.title} /></>)}
        {visibleGroups.flatMap(({ questions }) => questions).map((question, index) => <fieldset disabled={choicesLocked} className="work-question" key={question.id} lang="en"
          data-listening-question={listeningExam ? startingQuestion + index + 1 : undefined} tabIndex={listeningExam ? -1 : undefined}>
          <legend><span className="work-question-index">{startingQuestion + index + 1}</span>{question.prompt}</legend>
          <div className="work-options">{question.options.map((option, optionIndex) => <label className="work-option" key={optionIndex}>
            <input type="radio" name={question.id} value={optionIndex} checked={draft[question.id] === optionIndex} onChange={() => changeAnswer(question.id, optionIndex)} />
            <span className="work-letter" aria-hidden="true">{alphabet[optionIndex]}</span><span>{option}</span>
          </label>)}</div>
        </fieldset>)}
      </section>
    </div>}
    {task && <section className="work-panel work-open-task">
      <header className="work-review-head"><h2>{task.title}</h2><span className="work-tag"><Clock3 size={15} /> {(skill === 'writing' || skill === 'speaking') && suggestedMinutes[skill][active]} phút gợi ý</span></header>
      <p className="work-prose" lang="en">{task.prompt}</p>
      {task.cues.length > 0 && (requiredCues ? <div className="work-cues"><strong>{skill === 'writing' ? 'Yêu cầu của đề' : active === 1 ? 'Ba phương án' : 'Các ý cho sẵn'}</strong><ul lang="en">{task.cues.map((cue) => <li key={cue}>{cue}</li>)}</ul></div>
        : !examMode && <details className="work-cues"><summary><Lightbulb size={17} /> Gợi ý triển khai</summary><ul lang="en">{task.cues.map((cue) => <li key={cue}>{cue}</li>)}</ul></details>)}
      {skill === 'speaking' && <>
        <Recorder key={task.id} blob={recordings[task.id]} captureClosed={expired} reference={String(draft[task.id] ?? '')} pronunciation={speech[task.id]?.pronunciation} onPronunciationBusy={setPronouncing} onPronunciation={(pronunciation, metrics) => {
          setSpeech((current) => ({ ...current, [task.id]: {
            ...metrics,
            spokenWords: current[task.id]?.spokenWords ?? wordCount(String(draft[task.id] ?? '')),
            pronunciation,
          } }));
        }} onRecord={(blob) => {
          setRecordings((current) => ({ ...current, [task.id]: blob }));
          clearSpeech(task.id);
        }} onTranscribe={(text) => {
          changeAnswer(task.id, text.slice(0, 6500));
          clearSpeech(task.id);
        }} onAnalysis={({ transcript, duration, voiced, longestPause, pauses }) => {
          changeAnswer(task.id, transcript.slice(0, 6500));
          setSpeech((current) => ({ ...current, [task.id]: { duration, voiced, longestPause, pauses, spokenWords: wordCount(transcript) } }));
        }} />
        {speech[task.id] && !speech[task.id]?.pronunciation && <p className="work-message" role="status">Bản ghi đã được phân tích. Kiểm tra bản chép rồi chấm phát âm hoặc nộp bài để xem nhận xét.</p>}
      </>}
      <label className="work-answer-label" htmlFor={`response-${task.id}`}>{skill === 'writing' ? 'Bài viết của bạn' : 'Bản chép bài nói của bạn'}</label>
      <textarea className="work-input work-textarea" id={`response-${task.id}`} maxLength={6500} spellCheck={false} readOnly={pronouncing || choicesLocked} lang="en" placeholder={skill === 'writing' ? 'Write your response in English…' : 'Type or paste your spoken response in English…'} value={String(draft[task.id] ?? '')} onChange={(event) => changeAnswer(task.id, event.target.value)} />
      <div className="work-writing-count"><span>{examMode ? 'Thi thử · nhận nhận xét sau khi nộp' : draftStored ? 'Bản nháp lưu trên trình duyệt' : 'Trình duyệt không lưu được bản nháp'}</span><strong>{wordCount(String(draft[task.id] ?? ''))} / {task.minimum} từ</strong></div>
    </section>}
    <div className="work-panel work-practice-actions">
      <div className="work-actions">
        <button type="button" className="work-button work-secondary" disabled={active === 0 || !canOpenStep(active - 1)} onClick={() => selectStep(active - 1)}><ChevronLeft size={18} /> Phần trước</button>
        <button type="button" className="work-button work-secondary" disabled={active >= stepCount - 1 || !canOpenStep(active + 1)} onClick={() => selectStep(active + 1)}>Phần tiếp <ChevronRight size={18} /></button>
      </div>
      <button type="button" className="work-button" disabled={saving || pronouncing} onClick={() => filled < ids.length && !confirm && !choicesLocked ? setConfirm(true) : void submit()}><FileCheck2 size={18} /> {saving ? 'Đang nộp…' : confirm ? 'Vẫn nộp bài' : fullExamId ? skill === 'speaking' ? 'Nộp bài và xem kết quả' : 'Nộp và chuyển kỹ năng' : 'Nộp bài'}</button>
      {confirm && !saving && <p className="work-confirm" role="status">Còn {ids.length - filled} {objective ? 'câu' : 'phần'} bỏ trống. Bạn có thể quay lại làm tiếp hoặc nộp bài ngay.</p>}
      {submitError && <p className="work-error" role="alert">{submitError}</p>}
    </div>
  </div>;
}
