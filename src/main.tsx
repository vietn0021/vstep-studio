import { BookOpen, Clock3, FileQuestion, History, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { completedFullExams, isDailyStudyMinutes, recentAccountAttempts, type AccountProgress, type AccountState, type FullExamSummary, type VstepGoal } from '../content/account';
import { calendarDay } from '../content/calendar';
import { fullExamIdPattern, isVstepTarget, skills, type AccountGradeSync, type ExamSummary, type Grade, type Skill, type StudyMode, type VstepTarget } from '../content/types';
import AccountPanel from './AccountPanel';
import AdminPanel from './AdminPanel';
import Dashboard, { type View } from './Dashboard';
import ExamProgress from './ExamProgress';
import FullExam from './FullExam';
import Materials from './Materials';
import Practice from './Practice';
import Roadmap from './Roadmap';
import { studyDrill } from './study-plan';
import { accountRequest, formatScore, fromStorage, rotateExam, skillNames, studyRequest, toStorage, type HistoryEntry } from './study';
import { fullExamResult } from './vstep-score';
import './workspace.css';

const historyKey = 'vstep.attempts.v1';
const progressKey = 'vstep.progress.v1';
const guestTargetKey = 'vstep.target.guest';
const guestFullExamsKey = 'vstep.full-scores.v1';
const views = ['home', 'exams', 'plan', 'theory', 'materials', 'history', 'admin'] as const;
const accountModes = ['login', 'register', 'forgot', 'reset', 'verify'] as const;
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });
const guest: AccountState = { user: null, history: [], progress: [] };
type FullExamPointer = { id: string; examId: number };

function readRoute() {
  const fragment = window.location.hash.slice(1);
  const [page, rawId, rawSkill, rawMode, rawAttempt] = fragment.split('/');
  const skill = skills.find((entry) => entry === rawSkill);
  if (page === 'practice' && /^\d+$/.test(rawId ?? '') && skill) return {
    view: 'practice' as const, examId: Number(rawId), skill, mode: rawMode === 'exam' ? 'exam' as const : 'practice' as const,
    fromPlan: rawMode === 'plan', planReviewId: rawMode === 'plan' && fullExamIdPattern.test(rawAttempt ?? '') ? rawAttempt : undefined,
  };
  if (page === 'full-exam' && /^\d+$/.test(rawId ?? '') && fullExamIdPattern.test(rawSkill ?? '')) return { view: 'full-exam' as const, examId: Number(rawId), fullExamId: rawSkill };
  if (page === 'account') {
    const mode = accountModes.find((item) => item === rawId) ?? 'login';
    const token = (mode === 'reset' || mode === 'verify') && /^[A-Za-z0-9_-]{43}$/.test(rawSkill ?? '') ? rawSkill : undefined;
    return { view: 'account' as const, mode, token, returnToAdmin: rawSkill === 'admin' };
  }
  if (page.startsWith('theory-')) return { view: 'theory' as const };
  return { view: views.find((view) => view === page) ?? 'home' };
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [catalog, setCatalog] = useState<ExamSummary[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRequest, setCatalogRequest] = useState(0);
  const [directExam, setDirectExam] = useState<{ id: number; exam?: ExamSummary; error?: string }>();
  const [guestHistory, setGuestHistory] = useState(() => fromStorage<HistoryEntry[]>(historyKey, []));
  const [guestProgress, setGuestProgress] = useState(() => fromStorage<AccountProgress[]>(progressKey, []));
  const [guestFullExams, setGuestFullExams] = useState(() => fromStorage<FullExamSummary[]>(guestFullExamsKey, []));
  const [account, setAccount] = useState<AccountState>();
  const [guestGoal, setGuestGoal] = useState<VstepGoal>(() => {
    const saved = fromStorage<unknown>(guestTargetKey, null);
    if (isVstepTarget(saved)) return { target: saved };
    if (saved && typeof saved === 'object') {
      const target = 'target' in saved && isVstepTarget(saved.target) ? saved.target : undefined;
      const date = 'targetDate' in saved ? saved.targetDate : undefined;
      const minutes = 'dailyStudyMinutes' in saved ? saved.dailyStudyMinutes : undefined;
      return { target, targetDate: target && typeof date === 'string' && calendarDay(date) !== undefined ? date : undefined,
        dailyStudyMinutes: isDailyStudyMinutes(minutes) ? minutes : undefined };
    }
    return {};
  });
  const savingTarget = useRef(false);
  const user = account?.user ?? null;
  const canManage = user?.role === 'admin' || user?.role === 'editor';
  const { target, targetDate, dailyStudyMinutes } = (user ? account : guestGoal) ?? {};
  const fullExamKey = `vstep.full-current.${user?.id ?? 'guest'}`;
  const [pending, setPending] = useState<{ key: string; exam: FullExamPointer | null }>();
  const pendingExam = pending?.key === fullExamKey ? pending.exam : fromStorage<FullExamPointer | null>(fullExamKey, null);
  const history = user ? account!.history : guestHistory;
  const progress = user ? account!.progress : guestProgress;
  const mode: StudyMode = route.mode === 'exam' ? 'exam' : 'practice';
  const [review, setReview] = useState<HistoryEntry | null>(null);
  const [run, setRun] = useState(0);
  const [saveStatus, setSaveStatus] = useState('');
  const [planSelection, setPlanSelection] = useState<{ profile: string; day: number }>();
  const listedExam = route.view === 'full-exam' ? catalog.find(({ id }) => id === route.examId) : undefined;
  const unlistedId = route.view === 'full-exam' && !listedExam && (catalog.length || catalogError) ? route.examId : undefined;

  useEffect(() => {
    const controller = new AbortController();
    studyRequest<ExamSummary[]>('', { signal: controller.signal }).then(setCatalog).catch((error: Error) => {
      if (!controller.signal.aborted) setCatalogError(error.message);
    });
    return () => controller.abort();
  }, [catalogRequest]);

  useEffect(() => {
    if (!unlistedId) return;
    const controller = new AbortController();
    studyRequest<ExamSummary>(`?exam=${unlistedId}`, { signal: controller.signal }).then((exam) => setDirectExam({ id: unlistedId, exam })).catch((error: Error) => {
      if (!controller.signal.aborted) setDirectExam({ id: unlistedId, error: error.message });
    });
    return () => controller.abort();
  }, [unlistedId]);

  useEffect(() => {
    const controller = new AbortController();
    accountRequest(undefined, controller.signal).then(setAccount).catch(() => {
      if (!controller.signal.aborted) setAccount(guest);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const onRoute = () => setRoute(readRoute());
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const frame = requestAnimationFrame(() => {
      if (hash.startsWith('theory-')) document.getElementById(hash)?.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [route, run]);

  function go(fragment: string) {
    if (window.location.hash === `#${fragment}`) setRoute(readRoute());
    else window.location.hash = fragment;
  }

  function navigate(view: View) {
    setReview(null);
    go(view === 'practice' || view === 'full-exam' ? 'exams' : view);
  }

  function start(examId: number, skill: Skill, mode: StudyMode = 'practice', fromPlan = false) {
    setReview(null);
    setSaveStatus('');
    setRun((value) => value + 1);
    go(`practice/${examId}/${skill}${fromPlan ? '/plan' : mode === 'exam' ? '/exam' : ''}`);
  }

  function openFull(examId: number, id: string) {
    setReview(null);
    setSaveStatus('');
    go(`full-exam/${examId}/${id}`);
  }

  function startFull(examId: number) {
    const id = crypto.randomUUID();
    const exam = { id, examId };
    toStorage(fullExamKey, exam);
    setPending({ key: fullExamKey, exam });
    openFull(examId, id);
  }

  const completeFull = useCallback((id: string) => {
    if (fromStorage<FullExamPointer | null>(fullExamKey, null)?.id === id) toStorage(fullExamKey, null);
    setPending((current) => current?.key === fullExamKey && current.exam?.id === id ? { key: fullExamKey, exam: null } : current);
  }, [fullExamKey]);

  async function changeTarget(target: VstepTarget | null | undefined, targetDate?: string | null, dailyStudyMinutes?: number) {
    if (savingTarget.current) throw new Error('Đang lưu mục tiêu. Vui lòng thử lại sau.');
    const input = target !== undefined ? { target, targetDate, dailyStudyMinutes }
      : targetDate === undefined && isDailyStudyMinutes(dailyStudyMinutes) ? { dailyStudyMinutes } : undefined;
    if (!input) throw new Error('Nhập số phút ôn mỗi ngày hợp lệ.');
    savingTarget.current = true;
    try {
      if (user) {
        const updated = await accountRequest({ action: 'set-target', ...input });
        setAccount((current) => current?.user?.id === user.id ? { ...current, target: updated.target, targetDate: updated.targetDate,
          dailyStudyMinutes: updated.dailyStudyMinutes } : current);
      } else {
        const goal = {
          ...guestGoal,
          ...(target !== undefined && { target: target ?? undefined, targetDate: target && targetDate !== null ? targetDate ?? guestGoal.targetDate : undefined }),
          dailyStudyMinutes: dailyStudyMinutes ?? guestGoal.dailyStudyMinutes,
        };
        if (!toStorage(guestTargetKey, goal)) throw new Error('Trình duyệt chưa lưu được mục tiêu.');
        setGuestGoal(goal);
      }
    } finally {
      savingTarget.current = false;
    }
  }

  function saveGrade(examId: number, skill: Skill, grade: Grade, sync?: AccountGradeSync, fullExamId?: string): HistoryEntry {
    const entry: HistoryEntry = {
      id: sync?.attempt?.id ?? crypto.randomUUID(), date: sync?.attempt?.date ?? new Date().toISOString(),
      examId, skill, mode: fullExamId ? 'exam' : mode, score: grade.score, grade, fullExamId,
    };
    if (user || sync) {
      if (!user || sync?.userId !== user.id || !sync.attempt) {
        setSaveStatus('Bài đã được chấm. Chưa đồng bộ được vào tài khoản.');
        return entry;
      }
      setAccount((current) => {
        if (current?.user?.id !== user.id) return current;
        const attempts = [entry, ...current.history.filter(({ id }) => id !== entry.id)];
        return {
          ...current,
          history: recentAccountAttempts(attempts),
          fullExams: completedFullExams(attempts, current.fullExams),
          progress: updateProgress(current.progress, examId, skill, grade.score, entry.date),
        };
      });
      return entry;
    }
    const attempts = [entry, ...guestHistory.filter((old) => !fullExamId || old.fullExamId !== fullExamId || old.examId !== examId || old.skill !== skill)];
    const next = recentAccountAttempts(attempts);
    const nextProgress = updateProgress(guestProgress, examId, skill, grade.score, entry.date);
    const nextFullExams = completedFullExams(attempts, guestFullExams);
    setGuestHistory(next);
    setGuestProgress(nextProgress);
    setGuestFullExams(nextFullExams);
    const savedFullExams = !nextFullExams.length || toStorage(guestFullExamsKey, nextFullExams);
    const savedHistory = toStorage(historyKey, next);
    const savedProgress = toStorage(progressKey, nextProgress);
    if (!savedHistory || !savedProgress || !savedFullExams) setSaveStatus('Kết quả có trong phiên này. Trình duyệt không lưu được toàn bộ lịch sử.');
    return entry;
  }

  function rotate(pool: number[], skill: Skill, mode: StudyMode = 'practice', excluded?: number) {
    const byAttempt = new Map(progress.filter((entry) => entry.skill === skill).map((entry) => [entry.examId, entry.date]));
    const ordered = [...pool].sort((a, b) => (byAttempt.get(a) ?? '').localeCompare(byAttempt.get(b) ?? ''));
    const exam = rotateExam(ordered, skill, excluded, user?.id);
    if (exam !== undefined) start(exam, skill, mode);
  }

  function rotateFull(pool: number[]) {
    const runs = new Map<string, HistoryEntry[]>();
    for (const entry of history) {
      if (!entry.fullExamId) continue;
      const key = `${entry.examId}/${entry.fullExamId}`;
      const parts = runs.get(key) ?? [];
      parts.push(entry);
      runs.set(key, parts);
    }
    const completed = new Set([...runs.values()].filter(fullExamResult).map((parts) => parts[0].examId));
    const order = [...pool].sort((a, b) => Number(completed.has(a)) - Number(completed.has(b)));
    const examId = rotateExam(order, 'full', undefined, user?.id);
    if (examId !== undefined) startFull(examId);
  }

  let child;
  if (route.view === 'practice' && route.examId && route.skill) {
    const { examId, skill, fromPlan, planReviewId } = route;
    const planReview = planReviewId ? history.find((attempt) => attempt.id === planReviewId && attempt.examId === examId && attempt.skill === skill && attempt.fullExamId) : undefined;
    const historical = fromPlan ? planReview : review?.examId === examId && review.skill === skill ? review : undefined;
    const back = () => navigate(fromPlan ? 'plan' : historical ? 'history' : 'exams');
    if (!account) child = <div className="work-panel work-empty" role="status">Đang kiểm tra phiên học…</div>;
    else if (planReviewId && !planReview) child = <div className="work-panel work-empty"><p>Bài thi này đã ra khỏi lịch sử chi tiết.</p><button className="work-button" onClick={back}>Về lộ trình ôn</button></div>;
    else child = <Practice key={`${user?.id ?? 'guest'}/${examId}/${skill}/${mode}/${run}/${fromPlan}/${historical?.id ?? ''}`} examId={examId} skill={skill} userId={user?.id} mode={mode}
      previousGrade={historical?.grade} fullExamId={planReview?.fullExamId} focusId={planReview && studyDrill(skill, planReview.grade).review?.id}
      backLabel={fromPlan ? 'Lộ trình ôn' : undefined} onBack={back}
      onSubmit={(grade, sync) => saveGrade(examId, skill, grade, sync)} onRetry={() => start(examId, skill, mode, fromPlan)}
      onNext={fromPlan ? undefined : () => rotate(catalog.map(({ id }) => id), skill, mode, examId)} />;
  }
  if (route.view === 'full-exam' && route.fullExamId) {
    const { fullExamId } = route;
    const direct = directExam?.id === route.examId ? directExam : undefined;
    const exam = listedExam ?? direct?.exam;
    child = account && exam ? <FullExam key={`${user?.id ?? 'guest'}/${fullExamId}`} exam={exam} fullExamId={fullExamId} history={history} userId={user?.id}
      target={target} targetDate={targetDate} onTargetChange={changeTarget} onPractice={(skill) => start(exam.id, skill)}
      onSubmit={(skill, grade, sync) => saveGrade(exam.id, skill, grade, sync, fullExamId)}
      onExit={() => navigate('exams')} onRestart={() => startFull(exam.id)} onComplete={completeFull} />
      : <div className="work-panel work-empty" role="status">{direct?.error ?? 'Đang tải bài thi…'}</div>;
  }
  if (route.view === 'account') child = <AccountPanel key={`${route.mode}/${route.token ?? ''}`} user={user} email={account?.email}
    emailVerified={account?.emailVerified} loading={!account} mode={route.mode} token={route.token}
    onMode={(mode) => go(`account/${mode}${route.returnToAdmin ? '/admin' : ''}`)}
    onSubmit={async (action, username, password, email) => {
      const next = await accountRequest(action === 'register' ? { action, username, password, email } : { action, username, password });
      setReview(null);
      setAccount(next);
      if (route.returnToAdmin && (next.user?.role === 'admin' || next.user?.role === 'editor')) go('admin');
    }}
    onSecurity={async (action) => {
      const next = await accountRequest(action);
      if (action.action !== 'forgot-password') setAccount(next);
    }}
    onLogout={async () => {
      const next = await accountRequest({ action: 'logout' });
      setReview(null);
      setAccount(next);
      go('account/login');
    }} onHistory={() => navigate('history')} />;
  if (route.view === 'materials') child = <Materials />;
  if (route.view === 'admin') child = !account ? <div className="work-panel work-empty" role="status">Đang kiểm tra quyền truy cập…</div>
    : user && canManage ? <AdminPanel key={user.id} user={user} onCatalogChange={() => setCatalogRequest((value) => value + 1)} />
      : <section className="work-panel work-empty"><h1>Quản trị VSTEP</h1><p>{user ? 'Tài khoản này chưa có quyền quản trị.' : 'Đăng nhập bằng tài khoản quản trị hoặc biên tập viên.'}</p>
        <button className="work-button" type="button" onClick={() => go(user ? 'home' : 'account/login/admin')}>{user ? 'Về trang chủ' : 'Đăng nhập'}</button></section>;
  if (route.view === 'plan') child = account ? <Roadmap key={user?.id ?? 'guest'} target={target} targetDate={targetDate} dailyStudyMinutes={dailyStudyMinutes} onTargetChange={changeTarget} history={history}
    saved={user ? account.fullExams : guestFullExams} progress={progress} catalog={catalog} hasPending={Boolean(pendingExam)}
    selectedDay={planSelection?.profile === (user?.id ?? 'guest') ? planSelection.day : undefined} onDayChange={(day) => setPlanSelection({ profile: user?.id ?? 'guest', day })}
    onPractice={(examId, skill) => start(examId, skill, 'practice', true)}
    onReview={(entry) => go(`practice/${entry.examId}/${entry.skill}/plan/${entry.id}`)}
    onMock={(examId) => pendingExam ? openFull(pendingExam.examId, pendingExam.id) : startFull(examId)} />
    : <div className="work-panel work-empty" role="status">Đang tải lộ trình…</div>;
  if (route.view === 'history') {
    child = <section className="work-stack" aria-labelledby="history-title">
      <header className="work-heading"><div className="work-heading-icon"><History size={23} /></div><div><h1 id="history-title">Kết quả luyện tập</h1><p>{user ? `Lịch sử của ${user.username} được đồng bộ theo tài khoản.` : 'Lịch sử khách lưu trên trình duyệt này.'}</p></div></header>
      {account && !user && <div className="work-panel work-review-head"><p>Đăng nhập để lưu các bài làm tiếp theo trên tài khoản.</p><button className="work-button work-secondary" onClick={() => go('account/login')}>Đăng nhập</button></div>}
      {account && <ExamProgress key={user?.id ?? 'guest'} history={history} saved={user ? account.fullExams : guestFullExams} target={target} targetDate={targetDate} onTargetChange={changeTarget} onOpen={openFull} />}
      {!account ? <div className="work-panel work-empty" role="status">Đang tải lịch sử…</div> : history.length ? <div className="work-panel work-history">{history.map((entry, index) => {
        const title = catalog.find((exam) => exam.id === entry.examId)?.title ?? `Đề ${String(entry.examId).padStart(2, '0')}`;
        if (entry.fullExamId) {
          const id = entry.fullExamId;
          const sameExam = (other: HistoryEntry) => other.fullExamId === id && other.examId === entry.examId;
          if (history.slice(0, index).some(sameExam)) return null;
          const parts = history.filter(sameExam);
          const result = fullExamResult(parts);
          return <article key={id}>
            <span className="work-history-score">{result ? formatScore(result.overall) : `${parts.length}/4`}</span>
            <div><h2>{title} · Thi thử trọn bộ</h2><p>{result ? result.band.label : 'Đang làm'} · {dateFormat.format(new Date(entry.date))}</p></div>
            <button className="work-button work-secondary" type="button" onClick={() => openFull(entry.examId, id)}>{result ? 'Xem kết quả trọn bộ' : 'Tiếp tục thi'}</button>
          </article>;
        }
        const detail = entry.grade.kind === 'objective' ? `${entry.grade.correct}/${entry.grade.total} câu đúng` : 'Điểm luyện tập ước tính';
        return <article key={entry.id}>
          <span className="work-history-score" aria-label={`${formatScore(entry.score)} trên 10`}>{formatScore(entry.score)}</span>
          <div><h2>{title} · {skillNames[entry.skill]}</h2><p>{entry.mode === 'exam' ? 'Thi thử' : 'Luyện tập'} <span aria-hidden="true">·</span> {detail} <span aria-hidden="true">·</span> <Clock3 size={14} /> {dateFormat.format(new Date(entry.date))}</p></div>
          <button className="work-button work-secondary" type="button" onClick={() => { setReview(entry); go(`practice/${entry.examId}/${entry.skill}${entry.mode === 'exam' ? '/exam' : ''}`); }}>Xem kết quả</button>
        </article>;
      })}</div> : <div className="work-panel work-empty"><BookOpen size={30} /><h2>Bạn chưa có bài đã nộp</h2><button className="work-button" onClick={() => navigate('exams')}>Chọn đề luyện</button></div>}
    </section>;
  }

  if (catalogError && (route.view === 'home' || route.view === 'exams' || route.view === 'plan')) {
    return <main className="work-startup work-stack"><FileQuestion size={30} /><h1>Không tải được ngân hàng đề</h1><p role="alert">{catalogError}</p><button type="button" className="work-button" onClick={() => { setCatalogError(''); setCatalogRequest((value) => value + 1); }}><RefreshCw size={16} /> Thử lại</button></main>;
  }
  if (!catalog.length && (route.view === 'home' || route.view === 'exams')) return <main className="work-startup" role="status">Đang tải ngân hàng đề…</main>;

  return <Dashboard view={route.view} onNavigate={navigate} examCatalog={catalog} history={account ? progress : []} username={user?.username} canManage={canManage} activeMode={mode} onAccount={(mode) => go(`account/${mode}`)} onStart={start} onRotate={rotate} target={target} targetDate={targetDate} onTargetChange={account ? changeTarget : undefined}
    onStartFull={account ? startFull : undefined} onRotateFull={rotateFull} onResumeFull={account && pendingExam ? () => openFull(pendingExam.examId, pendingExam.id) : undefined}>
    {child}
    {(route.view === 'practice' || route.view === 'full-exam') && saveStatus && <p className="work-error" role="alert">{saveStatus}</p>}
  </Dashboard>;
}

function updateProgress(rows: AccountProgress[], examId: number, skill: Skill, score: number, date: string) {
  return [{ examId, skill, score, date }, ...rows.filter((row) => row.examId !== examId || row.skill !== skill)];
}

createRoot(document.getElementById('root')!).render(<App />);
