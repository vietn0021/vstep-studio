import type { Skill, VstepTarget } from '../content/types';
import type { GoalEstimate } from './goal-estimate';
import { formatScore, skillNames } from './study';

const minuteFormat = new Intl.NumberFormat('vi-VN');

const statuses: Record<GoalEstimate['status'], string> = {
  'no-date': 'Chọn ngày mục tiêu ở trên để tính thời gian còn lại.',
  elapsed: 'Thời gian ôn trước hạn đã kết thúc. Chọn ngày mới để tính lại.',
  'no-score': 'Làm một đề thi trọn bộ để lấy điểm đầu vào.',
  achieved: 'Điểm thi thử gần nhất đã đạt mốc mục tiêu.',
  insufficient: 'Cần hai lần thi trọn bộ cách nhau ít nhất 2 ngày để ước tính nhịp tiến bộ.',
  'on-track': 'Có thể kịp nếu giữ nhịp tiến bộ hiện tại.',
  behind: 'Khó kịp với nhịp tiến bộ hiện tại.',
  stalled: 'Khó kịp vì điểm thi thử chưa cho thấy đà tăng ổn định.',
};

type Props = {
  target: VstepTarget;
  targetDate?: string;
  budget: number;
  estimate: GoalEstimate;
  priorities: readonly Skill[];
};

export default function RoadmapEstimate({ target, targetDate, budget, estimate, priorities }: Props) {
  const { status } = estimate;
  const needsChange = status === 'behind' || status === 'stalled';
  const forecast = status === 'on-track' || status === 'behind';
  const showPriorities = needsChange || status === 'insufficient';

  return <section className="work-panel work-stack work-roadmap-estimate" aria-labelledby="roadmap-estimate-title">
    <h2 id="roadmap-estimate-title">Ước tính đạt {target}{targetDate && <> trước <time dateTime={targetDate}>{targetDate.split('-').reverse().join('/')}</time></>}</h2>
    <p className="work-roadmap-estimate-status" data-risk={needsChange} role="status">{statuses[status]}</p>
    {'daysLeft' in estimate && <dl className="work-roadmap-estimate-facts">
      <div><dt>Thời gian còn lại</dt><dd>{estimate.daysLeft} ngày</dd></div>
      <div><dt>Quỹ ôn trước hạn</dt><dd>{minuteFormat.format(estimate.availableMinutes)} phút</dd></div>
      {forecast && <div><dt>Điểm ước tính trước hạn</dt><dd>{formatScore(estimate.projectedScore)}/10</dd></div>}
    </dl>}
    {needsChange && (estimate.extraMinutes > 0 ? <p>
      {estimate.trial ? 'Thử thêm ' : 'Gợi ý tăng '}<strong>{estimate.extraMinutes} phút/ngày</strong>, lên <strong>{budget + estimate.extraMinutes} phút/ngày</strong>.
      {estimate.trial && ' Dành phần tăng thêm cho kỹ năng ưu tiên, rồi thi trọn bộ lại để đo tiến độ.'}
    </p> : <p>Dành thêm phần thời gian hiện có cho kỹ năng ưu tiên rồi thi trọn bộ lại để đo tiến độ.</p>)}
    {showPriorities && (priorities.length ? <p>Ưu tiên <strong>{skillNames[priorities[0]]}</strong>{priorities[1] && <>, sau đó ôn <strong>{skillNames[priorities[1]]}</strong></>}.</p>
      : <p>Điểm các kỹ năng đang ngang nhau. Hãy luân phiên ôn cả bốn kỹ năng.</p>)}
    {forecast && <p className="work-muted">Ước tính dựa trên điểm thi thử gần đây, giả sử bạn đã duy trì khoảng {budget} phút ôn mỗi ngày trong giai đoạn đó.</p>}
  </section>;
}
