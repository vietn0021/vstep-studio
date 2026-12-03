import type { ExerciseGroup, OpenTask } from './types';
import { additionalTopics, originalTopics } from './reading-topics.ts';

const topics = [...originalTopics, ...additionalTopics];

type Topic = (typeof topics)[number];
type Check = [prompt: string, right: string, choices: [string, string, string], explanation: string, tag: string];

export const examCatalog = topics.map(({ title, category }, index) => ({
  id: index + 1,
  title,
  topic: category,
  level: 'Bậc 3–5',
}));

function topicFor(examId: number, offset = 0) {
  if (!Number.isInteger(examId) || examId < 1 || examId > topics.length) {
    throw new RangeError('Không tìm thấy đề luyện tập.');
  }
  // Keep each release's rotation stable so saved results still point to the same questions.
  if (examId <= originalTopics.length) {
    return originalTopics[(examId - 1 + offset) % originalTopics.length];
  }
  return additionalTopics[(examId - originalTopics.length - 1 + offset) % additionalTopics.length];
}

const detail = 'chi tiết';
const main = 'ý chính';
const inference = 'suy luận';
const vocabulary = 'từ vựng trong ngữ cảnh';
const reference = 'từ quy chiếu';
const attitude = 'thái độ tác giả';

function report(t: Topic) {
  const headline = `A revised pilot in ${t.place}`;
  const paragraphs = [
    `When ${t.coordinator} announced ${t.project} in ${t.place}, many people signed up. Registrations, however, said little about whether the project could become part of people's routines. ${t.problem} The discrepancy gave organisers a practical obstacle to investigate before expanding the project.`,
    `The team first approached people who had registered but seldom used the scheme. This group had attracted little attention because most early comments came from enthusiastic regulars. Rather than inviting people to a long public meeting, organisers contacted them individually and offered the chance to reply in writing. They asked for one example of a recent difficulty and for the point at which the experience became inconvenient. Several answers described something specific that the project team could change.`,
    `The proposed response was deliberately modest. ${t.change} Nobody needed to learn an entirely new system. Regular participants were told which part of their familiar routine would be affected, and a coordinator stayed available while the revised arrangements were being introduced. Keeping the rest of the project stable had another advantage: it made a change in behaviour easier to interpret, even though this was not a controlled experiment.`,
    `The follow-up figures were promising. ${t.result} The organisers distinguished between people who tried the revised service once and those who returned. A busy launch day might have resulted from curiosity, while repeated participation required the arrangement to fit ordinary schedules. The distinction helped the team decide what to keep after the public attention faded.`,
    `There were suggestions to ${t.alternative}, which some residents thought could serve a different group of people. The organisers left that option on the table but chose to finish assessing the current pilot first. ${t.limit} This is a material constraint because it affects who can benefit. It would be misleading to announce that the scheme is available to everyone merely because it is open in principle.`,
    `One issue for the next meeting is whether to ${t.trial}. The team will consider costs and the amount of staff or volunteer time it would require. A striking increase in initial enquiries would hardly justify an arrangement that could not be maintained for a full season. The team has asked for examples of what now works and reports from anyone still unable to take part.`,
  ];
  const checks: Check[] = [
    ['What is the report mainly about?', 'How organisers revised a trial after identifying an obstacle and assessed the result.', ['How a public meeting led to the cancellation of a trial.', 'How organisers expanded a trial before hearing from participants.', 'How final registration figures were used to choose a new provider.'], 'Bài báo đi từ vấn đề ban đầu đến điều chỉnh thử nghiệm, kết quả và hạn chế còn lại.', main],
    ['What problem did the project face initially?', t.problem, [t.limit, 'The public had no way to register interest.', 'Regular users asked the organisers to end the project.'], `Đoạn 1 mô tả trở ngại ban đầu: ${t.problem}`, detail],
    ['In paragraph 2, what does “This group” refer to?', 'People who signed up but rarely used the scheme.', ['People who organised the launch.', 'People who used the scheme regularly.', 'People who had heard nothing about the scheme.'], 'Câu trước “This group” nói về những người đã đăng ký nhưng ít sử dụng.', reference],
    ['What did the team do in response to the complaints?', t.change, [`It decided to ${t.alternative}.`, `It decided to ${t.trial}.`, 'It stopped regular users from taking part during the trial.'], `Thay đổi đã thực hiện được nêu ở đoạn 3: ${t.change}`, detail],
    ['Why did the team keep the rest of the arrangements stable?', 'To make the effect of the new arrangement easier to interpret.', ['To avoid explaining the new arrangement to existing participants.', 'To guarantee that all later users would have the same experience.', 'To turn the pilot into a controlled experiment.'], 'Đoạn 3 cho biết giữ phần còn lại ổn định giúp phân tích thay đổi trong hành vi dễ hơn.', inference],
    ['Which development was observed after the change?', t.result, ['The organisers stopped contacting occasional users.', 'The alternative plan was adopted in every neighbourhood.', 'Participation was lower than on every previous day.'], `Đoạn 4 báo cáo kết quả quan sát: ${t.result}`, detail],
    ['Why did the organisers pay special attention to people who returned?', 'A return suggested that the scheme fitted everyday needs beyond initial curiosity.', ['The reactions of new participants had been recorded incorrectly.', 'It was easier to obtain payment information from returning participants.', 'The organisers wanted to exclude anyone who joined after the launch.'], 'Đoạn 4 phân biệt tò mò trong ngày mở cửa với việc quay lại vì phù hợp sinh hoạt.', inference],
    ['In paragraph 5, “material” most nearly means what?', 'Significant to the outcome.', ['Made from a particular fabric.', 'Already resolved.', 'Difficult to put in writing.'], 'Cụm “because it affects who can benefit” cho thấy “material” nghĩa là có ảnh hưởng đáng kể.', vocabulary],
    ['Which option is suggested for discussion at the next meeting?', `A plan to ${t.trial}.`, [`A decision to ${t.alternative} in every district.`, 'A decision to replace all volunteers with paid staff.', 'A plan to stop collecting comments.'], `Đoạn cuối nêu phương án tiếp theo: ${t.trial}.`, detail],
    ['Which description best fits the writer’s attitude?', 'Encouraged by the evidence, while acknowledging practical limits.', ['Convinced that no further evidence is necessary.', 'Dismissive of any improvement seen during a pilot.', 'Uncertain whether the trial actually happened.'], 'Tác giả mô tả kết quả là “promising” và dành riêng một đoạn để bàn về hạn chế, thể hiện đánh giá có điều kiện.', attitude],
  ];
  return { headline, paragraphs, checks };
}

function memoir(t: Topic) {
  const headline = `What I learned from volunteering in ${t.place}`;
  const paragraphs = [
    `On my first morning helping with ${t.project}, I arrived early enough to make tea. ${t.coordinator} had told me to bring a notebook. I had recently moved to ${t.place} and wanted to meet people outside my office. I had not expected to spend the morning listening to visitors explain why they had almost stayed away.`,
    `One visitor asked me where to leave a comment. I reached for a printed survey, certain that five quick questions would be enough. Instead of ticking the boxes, the visitor described the previous week's attempt to take part. ${t.problem} I wrote down the story and later asked another volunteer whether she had heard anything similar. She pulled a folded sheet from under her notebook. It was full of comments that had never fitted the questions on the official form.`,
    `We read those comments in pairs at the next planning meeting. Taking turns made it harder to overlook apparently minor complaints, and a new volunteer recognised that several of them shared the same cause. ${t.change} I was asked to explain the new arrangements to anyone who had used the old ones. At first I considered that a minor job. It turned out to be an important test of whether the revised instructions made sense to somebody who had never attended a meeting.`,
    `A few weeks later the pattern began to change. ${t.result} The records that persuaded me most were notes made by volunteers on ordinary, uneventful days. The opening had drawn people who would have come to almost any new activity. People returning when there was no celebration had a different reason to be there. The change had made something easier in daily life.`,
    `Not every conversation ended so well. ${t.limit} I brought up this limitation because it was tempting to present the project as a success and leave difficulties for someone else to solve. Our coordinator asked a colleague to write the problem into the meeting summary and asked me to bring one example to the next session. Other volunteers argued that we could ${t.alternative} instead. I was glad the group took that suggestion seriously, even though it would involve different work.`,
    `I still carry the notebook in my bag, and a reminder to ${t.trial} is on the last page. Becoming a volunteer did help me find friends in a new town, although the experience gave me something I had not been seeking. I learned how much there is to understand between receiving a comment and changing a routine. A survey can tell you who is broadly satisfied. It rarely tells you why somebody left early, what they would have needed to stay, or whether the same problem will affect the next person.`,
  ];
  const checks: Check[] = [
    ['Why did the narrator originally offer to help?', 'To get to know people away from work in a new town.', ['To collect responses for academic research.', 'To provide a service that was missing from the narrator’s office.', 'To replace a coordinator who had left the town.'], 'Người kể vừa chuyển đến thị trấn và muốn quen thêm người ngoài nơi làm việc.', detail],
    ['What did the first visitor do instead of completing the printed survey?', 'Described a past attempt to take part.', ['Waited until a public meeting to complain.', 'Asked to have their name removed from the mailing list.', 'Helped rewrite all five questions.'], 'Đoạn 2 nói người khách kể về lần thử tham gia của tuần trước thay vì đánh dấu vào phiếu.', detail],
    ['In paragraph 2, what does “It” refer to?', 'The folded sheet of comments.', ['The official survey form.', 'The second volunteer’s notebook.', 'The printed project catalogue.'], 'Ngay trước “It was full of comments”, tình nguyện viên lấy ra “a folded sheet”.', reference],
    ['What practical change followed the planning discussion?', t.change, [`The group agreed to ${t.alternative}.`, `The group immediately started to ${t.trial}.`, 'The volunteers stopped taking questions from returning visitors.'], `Đoạn 3 nêu thay đổi đã thực hiện: ${t.change}`, detail],
    ['What surprised the narrator about explaining the new arrangements?', 'It helped reveal whether the directions were clear to outsiders.', ['It repeated a task that visitors had already completed.', 'It made the narrator responsible for choosing the new site.', 'It required a different answer for each committee member.'], 'Đoạn 3 cho thấy việc giải thích là một phép thử xem hướng dẫn có rõ với người chưa từng dự họp hay không.', inference],
    ['In paragraph 4, “uneventful” is closest in meaning to what?', 'Without anything unusual happening.', ['Unable to be recorded accurately.', 'Taking place earlier than planned.', 'Unpleasant for all those involved.'], 'Từ này bổ nghĩa cho những ngày “ordinary”, đối lập với ngày khai trương có sự kiện.', vocabulary],
    ['Which remaining problem did the narrator bring to the meeting?', t.limit, [t.problem, 'The first survey had too many positive replies to count.', 'The volunteers had lost the planning notes.'], `Đoạn 5 nêu vướng mắc còn lại: ${t.limit}`, detail],
    ['What is the narrator’s view of the alternative proposed by other volunteers?', 'It deserved consideration even though it would call for different work.', ['It had already been fully tested and shown to be effective.', 'It would require repeating exactly the same volunteer tasks.', 'It was an attempt to hide the current project’s problems.'], `Người kể hoan nghênh việc nhóm cân nhắc phương án “${t.alternative}”, đồng thời thấy nó kéo theo công việc khác.`, attitude],
    ['What can be inferred about the usefulness of the original survey?', 'It captured general satisfaction more easily than explanations of specific difficulties.', ['It produced clearer examples than the voluntary comments.', 'It was designed for volunteers who had never met the public.', 'It showed that all participants wanted the same changes.'], 'Đoạn cuối nói khảo sát cho biết mức độ hài lòng chung nhưng khó lý giải tại sao ai đó về sớm.', inference],
    ['Which title would best capture the narrator’s experience?', 'Listening carefully before changing a shared routine', ['Why people no longer need volunteer activities', 'Organising a successful launch on the first attempt', 'How to replace volunteers with survey software'], 'Trọng tâm là điều người kể học được: lắng nghe ví dụ cá nhân để hiểu khó khăn trước khi thay đổi cách làm.', main],
  ];
  return { headline, paragraphs, checks };
}

function explainer(t: Topic) {
  const headline = `Access in practice in ${t.place}`;
  const paragraphs = [
    `A public service can be practically unavailable to many of the people it aims to serve. Eligibility describes who is allowed to use it. Access includes a longer chain: discovering the service, understanding the arrangements, fitting them around other commitments and coming back when needed. A break in one link can make a formally inclusive project disappointingly narrow. The most visible parts of a project are often the ones already working well.`,
    `Consider ${t.project} in ${t.place}. ${t.problem} The initial response to uneven participation might have been more publicity. A poster could have attracted newcomers without changing the conditions they faced. More people might have tried the service once and decided it was unsuitable. There is a difference between reaching people with an invitation and giving them a viable opportunity to act on it.`,
    `In this case there was a practical adjustment. ${t.change} The important thing is that the intervention addressed a step the user actually had to complete. Some advisers had argued that the organisers should ${t.alternative}, a proposal that would have represented a wider change. Before selecting one approach, it is useful to ask where users are dropping out. An expanded service might be worth the investment, or a narrowly targeted change might offer a better return for the effort.`,
    `After the change, an observation emerged. ${t.result} The evidence is consistent with the idea that removing a practical obstacle can have a substantial effect. It does not establish that the modification was equally helpful for every potential user. People with enough flexibility to adapt to a changed routine are easier to count than people who disengaged at an earlier stage. To learn about the second group, organisers may need to speak with people who never completed a registration.`,
    `There is still a constraint. ${t.limit} The improvement can be useful within a limited scope. Designers sometimes regard a remaining obstacle as an embarrassment and omit it from a report. This deprives other organisations of the information they need to decide whether a similar intervention could work elsewhere. A resource worth sharing includes the conditions under which the change succeeded.`,
    `One possible next step is to ${t.trial}. It should be tested against a clear question, such as whether it reaches somebody who was previously excluded or reduces the effort needed to use the scheme regularly. A larger audience is welcome, but numbers alone do not explain where an obstacle was removed. The test is informative when it connects outcomes to the choices people faced during their attempts to take part.`,
  ];
  const checks: Check[] = [
    ['What distinction does the first paragraph draw?', 'Having permission to use a service differs from being able to use it in practice.', ['Being told that a service exists makes a person automatically eligible.', 'Returning to a service is the same decision as registering.', 'Discovering a service is more important than changing how it works.'], '“Eligibility” là được phép sử dụng, còn “access” bao hàm các bước thực tế để tham gia và quay lại.', main],
    ['Which problem does the article give as a practical example?', t.problem, [t.limit, 'Organisers had put up too many posters around the site.', 'People needed written permission to make a suggestion.'], `Đoạn 2 giới thiệu trở ngại thực tế: ${t.problem}`, detail],
    ['Why might more publicity have produced a disappointing result?', 'It could increase trials while leaving the cause of people’s difficulties intact.', ['It would necessarily lower registrations among people who already knew about the service.', 'Publicity is useless whenever more than one service is available.', 'It would make the service free to people who did not need it.'], 'Đoạn 2 chỉ ra quảng bá làm nhiều người biết đến nhưng không tự thay đổi điều kiện khi tham gia.', inference],
    ['What does “viable” mean in paragraph 2?', 'Practical enough to use.', ['Easy to photograph.', 'Larger than expected.', 'Available for one day only.'], 'Cụm “a viable opportunity to act” nói về cơ hội khả thi, sau khi người dùng nhận được lời mời.', vocabulary],
    ['Which intervention was actually introduced?', t.change, [`The organisers decided to ${t.alternative}.`, `The organisers first decided to ${t.trial}.`, 'The project excluded anyone who had registered before the change.'], `Đoạn 3 nêu điều chỉnh đã đưa vào sử dụng: ${t.change}`, detail],
    ['What outcome is reported as evidence?', t.result, ['The project was extended to every nearby town immediately.', 'All eligible people joined within the first week.', 'Publicity was discontinued because nobody read the notices.'], `Đoạn 4 nêu kết quả: ${t.result}`, detail],
    ['In paragraph 4, who are “the second group”?', 'People who disengaged before their participation was easy to count.', ['Designers who wanted to expand every part of the service.', 'People whose schedules allow them to adapt easily.', 'Organisers who rejected the first observations.'], 'Đoạn 4 đối chiếu người dễ thích nghi với nhóm đã bỏ cuộc ở giai đoạn sớm.', reference],
    ['What is the writer’s view of the remaining constraint?', 'It should be reported so that others understand the limits of the results.', ['It proves previously reported gains were imaginary.', 'It should be left to others because nobody can learn from it.', 'It means organisers should suspend every service of this kind.'], `Đoạn 5 yêu cầu nêu rõ phạm vi thành công và hạn chế còn lại: ${t.limit}`, attitude],
    ['Which next step does the explainer propose testing?', `A way to ${t.trial}.`, [`A permanent commitment to ${t.alternative}.`, 'The removal of all participant feedback from later studies.', 'An immediate withdrawal of the practical change.'], `Đoạn 6 đề xuất thử: ${t.trial}.`, detail],
    ['What would make that next test useful according to the writer?', 'Evidence showing how a change affected the steps users had to take.', ['Evidence showing the total audience but leaving out the participation process.', 'A comparison of publicity budgets alone.', 'A new eligibility rule applied regardless of results.'], 'Kết bài nhấn mạnh liên hệ kết quả với lựa chọn và các bước mà người dùng thực sự trải qua.', inference],
  ];
  return { headline, paragraphs, checks };
}

function evaluation(t: Topic) {
  const headline = `What can ${t.place} learn from a local trial?`;
  const paragraphs = [
    `A committee asked to fund ${t.project} faces a familiar problem. Demanding certainty before acting can mean missing opportunities. Treating encouraging results as proof of success can lead to costly decisions based on unusually favourable conditions. In ${t.place}, the question is what the results justify. Enjoyment is worth measuring, but a funding decision must also account for reach, cost and reliability.`,
    `The starting point was clear. ${t.problem} The scheme tested one response. ${t.change} There was no comparison group facing similar conditions without the change, so the committee relied on records from before and afterwards. This reveals a pattern but cannot exclude other explanations, such as an event that changed who used the scheme during the same period.`,
    `The pattern itself is worth noting. ${t.result} Commentators who describe this as pure coincidence go beyond the data, just as those who attribute all of the improvement to the project do. The observation offers an opportunity to test the strongest explanation. For instance, if the operational adjustment really removed the initial barrier, a similar effect should be easier to detect among people who had experienced that barrier than among those who had never encountered it.`,
    `Possible bias also matters. People who answered questions about the scheme had already spent enough time with it to form an opinion. Their experience can reveal specific problems and preferences, but they are a poor proxy for everyone who might benefit. An independent review might recruit some eligible non-users. Continuing participants should hear that the project can improve even after positive feedback. Criticism can be evidence of a specific condition that needs to change rather than a judgment of the whole effort.`,
    `The committee must also consider an alternative proposal to ${t.alternative}. The fair question is what else could be done with comparable resources. The trial has lower immediate costs than some proposals but its cost may rise if the current arrangement needs repairs or constant staffing. ${t.limit} A budget that assumes away this limitation would give an unrealistically low estimate. A committee should allow a margin for necessary support and report which parts of the estimate have actually been tested.`,
    `A defensible next decision would be to ${t.trial} on a limited scale, publish the intended measures and agree on a review date. The committee can then ask if the observations justified the expense. A trial is valuable when it reduces uncertainty enough for the next decision. It seldom gives definitive answers about every location and every future year.`,
  ];
  const checks: Check[] = [
    ['What is the main purpose of the article?', 'To explain how a committee can use limited evidence to make a next decision.', ['To argue that enjoyment is the only fair measure of success.', 'To prove that local trials have no value in public policy.', 'To ask for the project to receive permanent funding at once.'], 'Bài viết bàn về phạm vi kết luận từ một thử nghiệm và cách dùng kết quả khi quyết định bước tiếp theo.', main],
    ['What response did the trial test?', t.change, [`A proposal to ${t.alternative}.`, `A follow-up plan to ${t.trial}.`, 'The replacement of observation with registration figures alone.'], `Đoạn 2 ghi rõ thay đổi được thử nghiệm: ${t.change}`, detail],
    ['What was one weakness of the before-and-after comparison?', 'An event around the same time might also have affected the result.', ['The original problem had never been described to the committee.', 'The committee had recruited too many comparison groups.', 'The reports were all completed before the adjustment was made.'], 'Đoạn 2 nói không có nhóm đối chứng nên không thể loại trừ tác động của một sự kiện trùng thời điểm.', inference],
    ['Which observation is the proposed follow-up trying to explain?', t.result, ['Non-users had already agreed to take part in a second comparison group.', 'The committee had achieved permanent funding before the pilot.', 'Costs had stayed constant throughout several years of expansion.'], `Quan sát nêu ở đoạn 3 là: ${t.result}`, detail],
    ['If the intervention was effective as intended, where should its effect be clearest?', 'Among people who previously experienced the obstacle it addressed.', ['Among all users equally, without regard to prior experience.', 'Among observers who had never visited the site.', 'Among people who would not have qualified for the project.'], 'Lập luận ở cuối đoạn 3 dự đoán hiệu quả rõ hơn với nhóm đã gặp đúng trở ngại được xử lý.', inference],
    ['What does “proxy” most nearly mean in paragraph 4?', 'Something taken as a substitute for what is hard to observe directly.', ['A financial charge for participation.', 'An objection to the way a project is run.', 'An advantage discovered after the project ends.'], 'Người tham gia phản hồi không đại diện tốt cho mọi người đủ điều kiện, nên là một “poor proxy”.', vocabulary],
    ['In paragraph 4, what does “Their experience” refer to?', 'The experience of people who answered questions about the scheme.', ['The experience of independent reviewers before they visited.', 'The experience of people who were not eligible.', 'The experience of other funding committees.'], '“Their” chỉ những người đã tiếp xúc đủ lâu để trả lời câu hỏi khảo sát.', reference],
    ['What specific limitation could affect the budget?', t.limit, [t.problem, 'All repairs have been scheduled for the same day.', 'Researchers hired more participants than the building could hold.'], `Đoạn 5 nêu hạn chế cần tính đến: ${t.limit}`, detail],
    ['What does the writer recommend in the short term?', `Try to ${t.trial} on a small scale and announce how it will be evaluated.`, [`Commit to ${t.alternative} in every neighbourhood before considering the evidence.`, 'Stop collecting feedback once regular users report satisfaction.', 'Repeat the previous year’s activities without a review date.'], `Đoạn cuối khuyến nghị thử ở quy mô nhỏ, công khai tiêu chí và hẹn ngày đánh giá: ${t.trial}.`, detail],
    ['What is the writer’s position on the value of the trial?', 'It can reduce uncertainty without providing a final answer for every situation.', ['It is useless as long as some questions remain.', 'Its positive results justify applying the project everywhere.', 'It was so well controlled that it proves precisely why outcomes changed.'], 'Kết bài đánh giá thử nghiệm có ích nếu giảm bất định cho quyết định tiếp theo, dù phạm vi chứng cứ còn giới hạn.', attitude],
  ];
  return { headline, paragraphs, checks };
}

const readingForms = [report, memoir, explainer, evaluation];
const topicOffsets = [0, 7, 14, 21];

export function getReading(examId: number): ExerciseGroup[] {
  return readingForms.map((writeArticle, passageIndex) => {
    const topic = topicFor(examId, topicOffsets[passageIndex]);
    const { headline, paragraphs, checks } = writeArticle(topic);
    const id = `r-${examId}-${passageIndex + 1}`;
    return {
      id,
      title: `Bài đọc ${passageIndex + 1} · ${headline}`,
      text: paragraphs.join('\n\n'),
      questions: checks.map(([prompt, right, choices, explanation, tag], index) => {
        const options = [right, ...choices];
        let seed = examId * 457 + passageIndex * 97 + index * 31;
        for (let position = options.length - 1; position > 0; position--) {
          seed = (seed * 16807) % 2147483647;
          const swap = seed % (position + 1);
          [options[position], options[swap]] = [options[swap], options[position]];
        }
        return { id: `${id}-${index + 1}`, prompt, options, answer: options.indexOf(right), explanation, tag };
      }),
    };
  });
}

export function getWriting(examId: number): OpenTask[] {
  const letter = topicFor(examId);
  const essay = topicFor(examId, examId <= originalTopics.length ? 10 : 5);
  const formal = examId % 2 === 1;
  const cues = formal
    ? ['Say what problem you had.', 'Explain how the problem affected your participation.', 'Suggest a practical change and ask how the proposal will be considered.']
    : ['Describe what someone can do as a volunteer.', 'Explain a benefit of taking part.', 'Suggest what you and your friend could arrange before going.'];
  const emailModel = formal
    ? [
      `Dear ${letter.coordinator},`,
      `I am writing about ${letter.project} in ${letter.place}. I heard encouraging comments and was keen to take part. However, I came across a practical difficulty that I hope the team can help resolve.`,
      `${letter.problem} It was difficult for me to make a firm plan, and I nearly decided to give up. I imagine that other people with commitments similar to mine may have had the same experience.`,
      `Could the team consider the suggestion to ${letter.trial}? It would be helpful to try the change on a small scale first. Please let me know whether participants can send examples before your next meeting.`,
      `Kind regards,\nAlex Morgan`,
    ]
    : [
      `Hi Jamie,`,
      `Thanks for asking about ${letter.project}. I spoke to ${letter.coordinator} after the last session. Volunteers can welcome people, show them how things work and write down any questions that come up. Nobody expects us to know everything on our first day.`,
      `I think it would be a good way for us to meet people outside our usual group. I also want to learn how to deal with practical problems. ${letter.limit} It might be interesting to hear what the team is already doing about it.`,
      `How about checking the timetable together on Thursday? If there are two places left, I can contact the organisers and ask them what we need to bring.`,
      `See you soon,\nAlex`,
    ];
  const statement = essay.debate[0].toLowerCase() + essay.debate.slice(1);
  const essayModel = [
    `Some people argue that ${statement} I broadly support the proposal, provided that a response addresses an identifiable need and its results are reviewed. A promise by itself does little to improve an ordinary person's experience.`,
    `One argument for action is that existing arrangements can exclude people without attracting much attention. Consider ${essay.project} in ${essay.place}. ${essay.problem} ${essay.change} The example illustrates the difference between announcing an opportunity and making it usable. An issue that seems small to a planner can be the reason someone never comes back.`,
    `On the other hand, supporters can underestimate the cost or assume that one solution will work for everyone. There is still a practical limitation. ${essay.limit} Some residents might prefer to ${essay.alternative}, which could meet a different set of needs. Time and money committed to one plan cannot be spent on another, so decision makers should compare realistic options.`,
    `A sensible approach is therefore to start with a trial, state what change is expected and check whether it happened. The review should include people who were unable to participate as well as regular users. Expanding the proposal is reasonable if it helps the intended group at a manageable cost. If the evidence is mixed, a more focused change may offer better value.`,
  ];

  return [
    {
      id: `w-${examId}-1`, title: 'Task 1 · Email', minimum: 120,
      prompt: formal
        ? `You tried to take part in ${letter.project} in ${letter.place}, but you had a practical difficulty. Write an email of at least 120 words to the coordinator, ${letter.coordinator}.`
        : `A friend has asked about volunteering with ${letter.project} in ${letter.place}. Write an email of at least 120 words replying to your friend.`,
      cues,
      tips: formal
        ? ['Dùng giọng lịch sự và nêu lý do viết ở đoạn mở đầu.', 'Mô tả hệ quả của vấn đề bằng một chi tiết cụ thể.', 'Trước lời chào cuối thư, đặt một câu hỏi để người nhận biết nên trả lời điều gì.']
        : ['Dùng lời chào và giọng phù hợp khi viết cho bạn bè.', 'Trả lời đủ ba ý bằng các đoạn ngắn.', 'Đề nghị một hành động có thời gian hoặc cách làm cụ thể.'],
      model: emailModel.join('\n\n'),
    },
    {
      id: `w-${examId}-2`, title: 'Task 2 · Essay', minimum: 250,
      prompt: `${essay.debate}\n\n${formal ? 'To what extent do you agree or disagree?' : 'Discuss arguments for and against this proposal and give your own opinion.'} Write an essay of at least 250 words, using specific reasons and examples.`,
      cues: ['State a clear position.', 'Explain an argument in favour and give a relevant example.', 'Consider a limitation or an opposing view.', 'Draw a conclusion that follows from your reasoning.'],
      tips: ['Đọc kỹ yêu cầu để phân biệt bài nêu mức độ đồng ý và bài thảo luận hai phía.', 'Mỗi đoạn thân bài nên có luận điểm, giải thích và ví dụ.', 'Sau ví dụ, giải thích vì sao ví dụ đó củng cố lập trường của bạn.'],
      model: essayModel.join('\n\n'),
    },
  ];
}

export function getSpeaking(examId: number): OpenTask[] {
  const first = topicFor(examId, 2);
  const second = topicFor(examId, 4);
  const discussion = topicFor(examId, 9);
  const presentation = topicFor(examId, examId <= originalTopics.length ? 19 : 6);
  return [
    {
      id: `s-${examId}-1`, title: 'Part 1 · Social interaction', minimum: 35,
      prompt: `Let’s talk about ${first.social}.\n1. What is one experience you have had with this?\n2. Have people’s attitudes towards it changed in recent years?\n\nNow let’s talk about ${second.social}.\n3. How does this affect everyday life where you live?\n4. What would you recommend to somebody who is new to your area?`,
      cues: ['Share a personal experience.', 'Compare the past and the present.', 'Describe a local effect and make a recommendation.'],
      tips: ['Trả lời trực tiếp rồi mở rộng bằng lý do hoặc ví dụ.', 'Dùng thì quá khứ cho trải nghiệm đã kết thúc.', 'Tập giọng tự nhiên và chia ý thành câu vừa phải.'],
      model: `When it comes to ${first.social}, I first learned about ${first.project} from a neighbour. She told me what to expect, so I felt comfortable trying it myself. I think it is easier to find out what is available now because people post first-hand accounts online.\n\nAs for ${second.social}, I like doing things with someone who knows the area well. I would recommend asking a local person about ${second.project} and checking when it is busiest before making plans.`,
    },
    {
      id: `s-${examId}-2`, title: 'Part 2 · Solution discussion', minimum: 60,
      prompt: `Your area is considering ${discussion.project}. The trial has revealed a difficulty. ${discussion.limit} The committee can fund only one option. Which would you recommend, and why would you reject the other two?`,
      cues: [`Continue with ${discussion.project} as it is.`, `Instead, ${discussion.alternative}.`, `Keep the current project and ${discussion.trial}.`],
      tips: ['Nêu ngay phương án bạn chọn.', 'So sánh ba phương án theo chi phí, mức khả thi hoặc đối tượng hưởng lợi.', 'Giải thích riêng vì sao hai lựa chọn còn lại kém phù hợp.'],
      model: `I would keep the present scheme and ${discussion.trial}. The main advantage is that people who already use it would not need to start again, while the team could see whether a small adjustment improves the service. The first option would take very little effort, but it also leaves the known difficulty in place. It might make sense to ${discussion.alternative} if the present scheme were failing altogether. In this situation I would rather gather evidence on the less disruptive option before spending money on a replacement.`,
    },
    {
      id: `s-${examId}-3`, title: 'Part 3 · Topic development', minimum: 85,
      prompt: `${presentation.debate}\n\nDevelop the topic using the ideas below or your own. Then answer these follow-up questions. Who might disagree with your recommendation, and why? What evidence would make you reconsider it?`,
      cues: ['Benefits for people who cannot take part easily today', 'Costs and responsibilities for the organisations involved', 'The effect on people’s routines over time'],
      tips: ['Giới thiệu lập trường trước khi triển khai các ý.', 'Mỗi ý có thể gồm khẳng định, giải thích và một ví dụ ngắn.', 'Trả lời thẳng hai câu hỏi mở rộng, kể cả khi quan điểm của bạn có điều kiện.'],
      model: `I would support the proposal where there is a clear local need. One example is ${presentation.project}. ${presentation.problem} This is the kind of practical barrier that makes a service less useful than it first appears. A suitable change could help more people join and give them a reason to come back. There are costs to consider, especially if the people organising it are already busy. An organisation facing a tight budget might prefer to ${presentation.alternative}. I could change my mind if a trial showed little benefit or if the alternative served more of the people currently being missed.`,
    },
  ];
}
