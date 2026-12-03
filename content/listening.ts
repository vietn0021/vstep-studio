import type { ExerciseGroup } from './types';
import { getExtraRecordings } from './listening-extra.ts';

export type ListeningQuestion = [
  prompt: string,
  correct: string,
  distractors: [string, string, string],
  clue: string,
  tag: 'Chi tiết' | 'Ý chính' | 'Mục đích' | 'Suy luận' | 'Thái độ',
];
export type Recording = [text: string, questions: ListeningQuestion[]];

const courses = ['ceramics', 'photography', 'creative writing', 'first aid', 'bookbinding', 'woodworking', 'bread making', 'printmaking', 'sign language', 'interview skills', 'watercolour painting', 'bike maintenance', 'podcasting', 'cooking', 'film editing'];
const places = ['the east studio', 'the lecture theatre', 'the staff lounge', 'the ground-floor hall', 'the training suite', 'the west studio', 'the library annexe', 'the seminar room', 'the main auditorium', 'the upstairs gallery', 'the courtyard', 'the boardroom', 'the small gym'];
const people = ['Kelly', 'Mei', 'Sam', 'Alex', 'Harper', 'Elliot', 'Noor', 'Amir', 'Jamie', 'Dylan', 'Kim'];
const products = ['a desk lamp', 'a folding chair', 'a travel mug', 'a portable radio', 'a backpack', 'a keyboard', 'a hand mixer', 'a wall clock', 'a rice cooker', 'a bicycle lock', 'a camping stove', 'a small fan', 'a blender', 'a power bank'];
const attractions = ['the city museum', 'the tiled market', 'the riverside gardens', 'the harbour', 'the old observatory', 'the hilltop fort', 'the modern art gallery', 'the butterfly house', 'the sculpture park', 'the railway museum', 'the botanical garden', 'the windmill'];
const stops = ['Central Square', 'Market Street', 'Museum Road', 'Harbour Gate', 'North Bridge', 'Willow Lane', 'City Library', 'Cedar Park', 'River Station', 'College Gate', 'South Pier'];
const dates = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hours = ['eight thirty', 'nine', 'nine thirty', 'ten', 'ten thirty', 'eleven', 'eleven thirty', 'noon', 'twelve thirty', 'one', 'one thirty', 'two', 'two thirty', 'three', 'three thirty', 'four', 'four thirty', 'five'];
const facilities = ['leisure centre', 'language school', 'local library', 'arts centre', 'recording studio', 'community kitchen', 'business centre', 'student union', 'youth theatre', 'science museum', 'sports club', 'music school'];
const objects = ['a blue umbrella', 'a green folder', 'a black jacket', 'a silver flask', 'a red notebook', 'a white helmet', 'a yellow scarf', 'a grey tablet case', 'an orange pencil case', 'a small camera bag', 'a pair of brown gloves', 'a purple lunch box', 'a white phone charger'];
const weather = ['strong winds', 'heavy rain', 'thick fog', 'extreme heat', 'ice on the path'];
const containers = ['a folder', 'a tin', 'a cloth bag', 'a wide pot', 'a ring binder', 'a padded envelope', 'a small cardboard box'];

function pick<T>(values: readonly T[], index: number, offset = 0): T {
  return values[(index + offset) % values.length];
}

function shortMessages(i: number): Recording[] {
  const className = pick(courses, i);
  const programme = pick(courses, i * 2, 8);
  const previousRoom = pick(places, i, 0);
  const newRoom = pick(places, i, 2);
  const suggestedRoom = pick(places, i, 4);
  const attraction = pick(attractions, i, 5);
  const item = pick(products, i, 5);
  const caller = pick(people, i, 3);
  const recipient = pick(people, i, 7);
  const firstDay = pick(dates, i, 1);
  const alternativeDay = pick(dates, i, 3);
  const confirmedDay = pick(dates, i, 5);
  const collectionPlace = pick(facilities, i, 5);
  const lostItem = pick(objects, i, 2);
  const groupSize = 8 + i % 9;
  const price = 12 + i % 16;
  const oldTime = hours[i % 11];
  const newTime = hours[(i % 11) + 2];
  const lateTime = hours[(i % 11) + 4];
  const oldStop = pick(stops, i, 0);
  const newStop = pick(stops, i, 3);
  const endStop = pick(stops, i, 6);
  const route = 14 + i;
  const courseFee = 24 + (i * 3) % 23;
  const contact = pick(people, i, 5);
  const interviewTime = hours[3 + i % 10];
  const meetingTime = hours[1 + i % 10];
  const unexpectedWeather = pick(weather, i);
  const equipment = pick(containers, i);

  return [
    [
      `Before you go to your ${className} workshop, please check the room number. We normally teach in ${previousRoom}, but the ceiling there is being repaired. We did ask for ${suggestedRoom}. It was already booked, so please go straight to ${newRoom}. Your tutor will meet you at the door.`,
      [['Where will the class take place today?', newRoom, [previousRoom, suggestedRoom, 'the reception area'], `Sau “so please go straight to”, địa điểm được chốt là ${newRoom}.`, 'Chi tiết']],
    ],
    [
      `Hello, ${recipient}. It's ${caller} from the repair shop. We finished fixing your ${item.slice(item.indexOf(' ') + 1)} yesterday. We said you could pick it up on ${firstDay}, but our shop will be closed that day. ${alternativeDay} is also fully booked. Could you come by on ${confirmedDay} instead? I'll keep it at the counter for you.`,
      [['On which day should the customer collect the item?', confirmedDay, [firstDay, alternativeDay, pick(dates, i, 6)], `Người gọi đổi lịch và hỏi “Could you come by on ${confirmedDay} instead?”`, 'Chi tiết']],
    ],
    [
      `Hello, everyone. We will still be visiting ${attraction} today. If you read the programme yesterday, you might be expecting to leave at ${oldTime}. The guide has asked us to leave at ${newTime} instead. Please check in before boarding. We cannot move to the ${lateTime} departure because the guide is booked with another group.`,
      [['When does the group leave today?', newTime, [oldTime, lateTime, hours[(i % 11) + 3]], `“The guide has asked us to leave at ${newTime} instead” cập nhật lịch trong chương trình.`, 'Chi tiết']],
    ],
    [
      `This is a message for passengers on route ${route}. Construction has closed the regular bus stop at ${oldStop} for the next two days. For buses towards ${endStop}, please catch the service at ${newStop}. There is a temporary sign next to the ticket machine. The usual timetable is still in effect.`,
      [[i % 2 ? 'What is the purpose of the announcement?' : 'Where should passengers board the bus?', i % 2 ? 'To direct passengers to a different stop' : newStop, i % 2 ? ['To announce a new timetable', 'To warn that the entire route is closed', 'To explain how to buy a ticket'] : [oldStop, endStop, pick(stops, i, 8)], `“Please catch the service at ${newStop}” là chỉ dẫn chính khi điểm dừng quen thuộc đang sửa.`, 'Mục đích']],
    ],
    [
      `Hello, and thank you for calling the ${collectionPlace}. If you're asking about ${lostItem}, we found one by the lockers this morning. Please ring back and describe a small mark on it so we can make sure it belongs to you. Once we confirm it is yours, you can collect it without filling in any forms.`,
      [['What must the caller do before collecting the item?', 'Describe a mark on it', ['Complete a form', 'Ask someone to open the lockers', 'Show the original receipt'], '“Ring back and describe a small mark” là bước xác nhận chủ sở hữu.', 'Chi tiết']],
    ],
    [
      `If you have signed up for the ${programme} class, the fee for next month is ${courseFee} pounds. The website still shows ${courseFee + 5} pounds because the page has not been updated. There is an optional materials kit for ${courseFee - 7} pounds, but you can bring your own supplies. Let ${contact} know by Friday if you want the kit.`,
      [['How much is the class itself next month?', `£${courseFee}`, [`£${courseFee + 5}`, `£${courseFee - 7}`, `£${courseFee * 2 - 7}`], `“The fee for next month is ${courseFee} pounds” nói về học phí. Bộ dụng cụ là khoản tự chọn.`, 'Chi tiết']],
    ],
    [
      `Hi, ${caller}, this is ${contact}. Thank you for applying to help at the ${pick(facilities, i, 9)}. Your interview is on ${alternativeDay} at ${interviewTime}. You don't need to arrive at ${meetingTime} for the staff meeting; that is only for current volunteers. Please bring the name of someone we may contact as a reference.`,
      [[i % 2 ? 'What should the applicant bring?' : 'Which event is the applicant expected to attend?', i % 2 ? 'The name of a reference' : 'The interview', i % 2 ? ['A staff access card', 'A letter from a current volunteer', 'A list of meetings'] : ['The staff meeting', 'A training workshop', 'A public tour'], `“Your interview is on ${alternativeDay}” và “bring the name of someone we may contact” là hai yêu cầu dành cho người ứng tuyển.`, 'Chi tiết']],
    ],
    [
      `If you're waiting for the outdoor tour of ${pick(attractions, i, 9)}, we need to tell you about a change. Because of ${unexpectedWeather}, the ground outside is closed to visitors. Your ticket still covers a short indoor tour with the same guide. We will return the ticket price if you would prefer to come back another day.`,
      [['Why has the outdoor tour changed?', `Because of ${unexpectedWeather}`, [`Because of ${pick(weather, i, 1)}`, 'The guide is unavailable', 'The tickets were oversold'], `Nguyên nhân đứng sau “Because of” là ${unexpectedWeather}. Vẫn có tour trong nhà nếu khách muốn ở lại.`, 'Chi tiết']],
    ],
    [
      `Welcome to the ${pick(facilities, i, 0)}. Lunch costs ${price} pounds per person, and we have tables that can take up to ${groupSize} people. Groups of ${groupSize + 1} or more may be split across two tables. Place your order at the counter before you sit down, even if you have a table booked.`,
      [[i % 2 ? 'What should all customers do first?' : 'What happens to some groups larger than one table can take?', i % 2 ? 'Order at the counter' : 'They may sit at separate tables', i % 2 ? ['Choose a table', 'Wait by the entrance', 'Make another booking'] : ['They must leave a deposit', 'They must arrive separately', 'They are charged more per person'], `“Split across two tables” nghĩa là ngồi hai bàn; “before you sit down” chỉ thứ tự gọi món.`, 'Chi tiết']],
    ],
    [
      `One final reminder before we start the ${pick(courses, i, 10)} session. I have spare materials if you didn't get the email, so nobody needs to go out and buy anything now. I will give you finished samples to take home. Next time, please bring ${equipment} to keep them in so they don't get damaged on the way.`,
      [['What are learners asked to bring next time?', equipment, [pick(containers, i, 1), 'a shopping receipt', 'a finished sample'], `“Next time, please bring ${equipment}” nói rõ vật dùng đựng mẫu, không phải nguyên liệu buổi học.`, 'Chi tiết']],
    ],
  ];
}

function conversations(i: number): Recording[] {
  const booking = pick(courses, i, 2);
  const facility = pick(facilities, i, 4);
  const originalRoom = pick(places, i, 1);
  const canUseRoom = pick(places, i, 7);
  const earlierTime = hours[i % 8];
  const originalTime = hours[(i % 8) + 1];
  const laterTime = hours[(i % 8) + 2];
  const coordinator = pick(people, i, 2);
  const courseMember = pick(people, i, 6);
  const excursion = pick(attractions, i, 4);
  const departure = pick(stops, i, 3);
  const deadline = pick(dates, i, 5);
  const nextDay = pick(dates, i, 6);
  const initialPlace = pick(facilities, i, 7);
  const checkIn = pick(places, i, 2);
  const interviewerDay = pick(dates, i, 3);
  const travelIssue = i % 2 ? 'the last bus leaves before then' : 'my evening class begins at that time';
  const alternative = i % 2 ? 'read the safety notes' : 'practise the short introduction';
  const outcome = i % 3 ? 'send a voice message' : 'fill in a short form';
  const trialItem = pick(products, i, 11);
  const trials = 12 + i % 10;
  const completers = trials - 3;

  return [
    [
      `Hi. I booked ${originalRoom} for today's ${booking} class at ${originalTime}. ${coordinator} said I should ring today to check the booking.
Yes, I'm glad you called. That room has no power while the engineers are testing the lights. We can lend you ${canUseRoom} at ${earlierTime}, but the whole group would have to arrive early.
Several people are in class until ${originalTime}. Could we keep the original time and go somewhere else in the building?
Not at that time. ${canUseRoom} is free again at ${laterTime}. That is the only slot today when I can fit everyone in.
Let's take ${laterTime}, then. I'll email the class. Could you leave a notice on the old classroom door, just in case?
I can do that. Please tell your group to use the side entrance, as the main doors are locked between sessions.`,
      [
        ['Why is the original room unavailable?', 'Electrical equipment is being checked', ['Another class has reserved it', 'It cannot fit the whole group', 'The instructor cancelled the booking'], '“No power while the engineers are testing the lights” cho biết phòng mất điện trong lúc kiểm tra.', 'Suy luận'],
        ['Why is the earlier time unsuitable?', 'Some learners cannot get there yet', ['The door will be locked all morning', 'The room is too small', 'The caller is teaching another class'], '“Several people are in class until” giải thích vì sao học viên chưa tới được.', 'Chi tiết'],
        ['What time do the speakers eventually agree on?', laterTime, [earlierTime, originalTime, hours[(i % 8) + 3]], `“Let's take ${laterTime}, then” xác nhận giờ cuối cùng được chọn.`, 'Chi tiết'],
        ['What does the caller ask the employee to do?', 'Put a notice at the original room', ['Email the class', 'Unlock the main entrance', 'Bring equipment to the new room'], 'Người gọi nói sẽ tự gửi email, rồi nhờ “leave a notice on the old classroom door”.', 'Chi tiết'],
      ],
    ],
    [
      `Are you joining us at ${excursion}, ${courseMember}? We were going to meet at ${departure}, but I've found a coach that can drop us right at the entrance.
That sounds easier. Is there still an extra charge? The old plan was to pay for the local bus ourselves.
No. The ${facility} will pay for the coach. The entrance ticket is still our responsibility. We have a discount code, but it only works if we buy tickets by ${deadline}.
Can I book for someone else as well? A friend wants to join but won't be back until ${nextDay}.
Yes, if you know their full name. The tickets are named and the venue will check them against ID. You can add both names to the same booking.
Great. Could you send me the new pickup point? I have the first address written on my calendar.`,
      [
        ['What has changed in the transport arrangements?', 'A coach now goes straight to the venue', ['Participants will need to pay for the coach', 'Everyone must get the local bus', 'The group will walk from its original meeting point'], '“A coach that can drop us right at the entrance” mô tả thay đổi phương tiện.', 'Chi tiết'],
        ['What must travellers do to get the discount?', `Buy tickets by ${deadline}`, [`Wait until ${nextDay} to pay`, 'Book an extra coach seat', 'Show identification to the coach driver'], 'Cụm “it only works if” giới thiệu điều kiện hạn mua vé.', 'Chi tiết'],
        ['Why is the friend’s full name needed?', 'The venue checks each named ticket against identification', ['The coach driver charges passengers by name', 'The discount code must be printed on the friend’s ID', 'The friend cannot share a booking with the caller'], '“The tickets are named and the venue will check them against ID” giải thích yêu cầu họ tên đầy đủ.', 'Mục đích'],
        ['Why does the speaker ask for the pickup point?', 'The calendar has the old address', ['The venue has stopped accepting groups', 'The friend needs to show two types of ID', 'The bus price changed again'], '“I have the first address written on my calendar” cho biết thông tin hiện có là địa chỉ cũ.', 'Suy luận'],
      ],
    ],
    [
      `Thank you for coming to the ${initialPlace}, ${coordinator}. The late shift is the easiest to join, but you asked about an earlier start on ${interviewerDay}.
Yes, ${travelIssue}. I can come in before lunch on weekends, too, if that helps.
Let's start with an early shift on ${interviewerDay}. To begin with, you will work at the information desk. We normally train new people on the phone first, but the colleague who trains them is away.
Fine. Should I do anything before I come in?
It would help if you could ${alternative}. I emailed you a link yesterday. You can leave the registration form until you get here; I will help you with it in ${checkIn}.
Thanks. I'll check my email and be at the front door ten minutes early.`,
      [
        ['Why does the applicant prefer an earlier shift?', i % 2 ? 'There is no bus home late enough' : 'It would clash with a class', [i % 2 ? 'It would clash with a class' : 'There is no bus home late enough', 'The early shift pays more', 'The information desk closes at lunch'], `“${travelIssue}” cho biết trở ngại cá nhân của ca muộn.`, 'Chi tiết'],
        ['Why will the new volunteer begin at the information desk?', 'The phone trainer is away', ['The volunteer has already completed phone training', 'There is no phone at the centre', 'Information desk training is compulsory'], '“But the colleague who trains them is away” nêu lý do đổi trình tự đào tạo.', 'Suy luận'],
        ['What preparation does the manager request?', alternative.charAt(0).toUpperCase() + alternative.slice(1), ['Complete the registration form at home', 'Ask a colleague to exchange shifts', 'Prepare a tour of the building'], `Sau “It would help if you could”, quản lý yêu cầu người mới ${alternative}.`, 'Chi tiết'],
        ['When will the volunteer deal with the registration form?', 'After arriving at the centre', ['Before starting the online preparation', 'When applying for a shift by phone', 'After finishing the first week of work'], '“You can leave the registration form until you get here” nói rõ có thể điền khi đã tới nơi.', 'Chi tiết'],
      ],
    ],
    [
      `How did your group trial go? I remember you wanted to see if people could set up ${trialItem} using only the instruction leaflet.
We invited ${trials} people and ${completers} ended up taking part. Three cancelled beforehand. Everyone who came managed to finish. The problem was that several of them had to read step three twice.
Then should we shorten the whole leaflet? There are many words on the first page.
Maybe eventually, but we need more evidence first. I want to draw the third step and test the same leaflet again with just that change. That way we'll know what difference the picture made.
Good point. Last time you interviewed people afterwards. Will you do that again?
This time I'd like them to ${outcome} at home. They may give more honest comments when we aren't sitting right beside them.`,
      [
        ['How many people actually took part?', `${completers}`, [`${trials}`, '3', `${completers - 3}`], `“${completers} ended up taking part” phân biệt số người tham gia và số được mời.`, 'Chi tiết'],
        ['What difficulty did several participants have?', 'They had to read one instruction again', ['They could not find the leaflet at the start', 'They ran out of time to complete the task', 'They had less equipment than they needed'], '“Several of them had to read step three twice” nói rõ khó khăn ở bước ba.', 'Chi tiết'],
        ['Why change only the third step first?', 'To see the effect of adding a picture', ['To cut the printing budget', 'To improve the final step instead', 'To make every page equally short'], '“We’ll know what difference the picture made” nói về việc giữ các yếu tố khác cố định.', 'Mục đích'],
        ['What does the speaker hope to obtain in the next trial?', 'More candid responses', ['A larger sample of participants', 'More requests for interviews', 'Fewer completed trials'], '“More honest comments” là cách nói trực tiếp tương ứng với “more candid responses”.', 'Suy luận'],
      ],
    ],
  ];
}

type Pilot = [
  project: string, barrier: string, firstProposal: string, trial: string,
  result: string, uncertainty: string, recommendation: string,
];

const pilotProjects: Pilot[] = [
  ['the repair café', 'visitors were bringing appliances the volunteers were not qualified to open', 'ban every electrical item', 'publish a short list of safe items and offer telephone checks before each session', 'more visitors arrived with items the volunteers could actually repair', 'the volunteers have not tested the advice with visitors who speak limited English', 'ask a bilingual volunteer to review the list'],
  ['the evening library', 'students were leaving because they could not find a quiet seat after work', 'buy more computers', 'mark one little-used room as a quiet study area after six', 'the queue for desks in the main reading room became shorter', 'most of the figures were collected outside exam season', 'count the desk queue again during exams'],
  ['the neighbourhood walking map', 'new residents could not judge how steep some local streets were', 'draw a shorter route through town', 'add a separate symbol to show steep stretches', 'more people said they felt able to plan a suitable walk', 'everyone who answered the survey uses a smartphone', 'test a printed map at the information desk'],
  ['the school food cupboard', 'staff regularly ran out of breakfasts before late-arriving pupils reached the cupboard', 'ask every pupil to arrive earlier', 'hold back a small tray for the second break', 'pupils in the later group got breakfast more consistently', 'staff collected figures for only one week', 'check whether the pattern continues for a full month'],
  ['the tool library', 'members returned equipment with small parts missing', 'raise the deposit on every loan', 'attach a photo checklist to each tool case', 'staff spent less time searching for loose parts', 'the checklist wears out very quickly on equipment used outdoors', 'try water-resistant copies on the most borrowed tools'],
  ['the local arts festival', 'people with limited mobility could not see the stage from the entrance', 'replace the stage with a larger one', 'reserve one clear viewing area close to an accessible entrance', 'fewer visitors asked to be moved after a show had started', 'the pilot covered only seated events', 'test the same idea at a standing event'],
  ['the town recycling service', 'new tenants were putting glass in the mixed recycling bin', 'buy a completely new set of bins', 'put picture labels on the existing lids and on the wall behind them', 'staff found less glass in the wrong bins', 'the largest apartment blocks did not take part', 'test the labels in a busy apartment block'],
  ['the autumn shuttle', 'some regular passengers missed the last bus because they confused weekday and weekend times', 'run the same timetable seven days a week', 'print the two sets of times on separate coloured cards', 'staff dealt with fewer calls about the final departure', 'the organiser has not checked whether the colours are easy for everyone to distinguish', 'add distinctive headings and test them with passengers'],
  ['the museum audio guide', 'visitors struggled to find the number for objects displayed in groups', 'record a separate audio introduction for every room', 'place large number signs beside the groups on the display', 'people found the right recording more quickly', 'the signs were only tested during the morning', 'repeat the timing during a crowded visiting period'],
  ['the rain garden', 'water pooled across the path leading to the playground', 'resurface the entire path', 'cut a shallow channel into the nearby planted strip', 'water left the path sooner after ordinary rain', 'there has been no prolonged storm since the channel opened', 'observe the path during a long spell of heavy rain'],
  ['the senior laptop club', 'members arrived with different questions and spent most of the meeting waiting', 'run a lecture on a different topic each week', 'let members book short sessions for individual questions', 'people got through more of their own tasks in one visit', 'several people said they could not use the online booking page', 'try accepting bookings by telephone as well'],
  ['the farmers market', 'customers could not tell which stalls took card payments', 'ask all sellers to buy new card readers', 'give stallholders a sign showing which payments they accept', 'less time was spent asking about payment before shopping', 'only stallholders near the entrance joined the trial', 'offer the signs to traders in the centre of the market'],
  ['the waterfront cycle lane', 'pedestrians frequently stepped into the cycle route near a crossing', 'move the entire route to a different street', 'mark out a waiting area before the crossing', 'there were fewer sudden stops by cyclists at that point', 'road maintenance kept traffic unusually light during the trial', 'observe the crossing again on an ordinary weekday'],
  ['the animal shelter', 'applicants were missing an important step in the adoption process', 'make everyone attend a group briefing', 'send a one-page checklist with every appointment reminder', 'more applicants arrived with the documents ready', 'many reminders were sent to people who had adopted animals before', 'test the checklist with first-time applicants'],
  ['the rehearsal centre', 'groups were leaving late, which meant the next musicians could not set up on time', 'put a member of staff in every room', 'add a short buffer between the bookings', 'fewer sessions started late', 'the change might reduce the total number of sessions on busy days', 'measure how many requests cannot be booked next month'],
  ['the community kitchen', 'ingredients were regularly bought twice because teams used different lists', 'ask a single person to do all the shopping', 'put one shared list next to the cupboard', 'teams reported fewer duplicate purchases', 'small groups may update the list more reliably than groups with rotating members', 'try the list with a bigger team'],
  ['the outdoor history trail', 'rain often made the small printed captions unreadable', 'replace all paper signs with electronic screens', 'move the existing signs under the edge of the shelter', 'more visitors paused to read the signs after light rain', 'none of the trial visitors used a wheelchair', 'ask wheelchair users to check the height and position of each sign'],
  ['the station information desk', 'travellers were asking for directions to a platform that had been renamed', 'make more announcements over the loudspeaker', 'add both the old and new platform names to a sign', 'the number of direction questions fell', 'the station does not know if passengers from abroad found the names clear', 'observe how first-time international visitors use the sign'],
  ['the secondary school garden', 'plants went without water whenever the usual volunteer was away', 'buy an automatic watering device immediately', 'give each afternoon group a marked watering slot', 'plants had fewer dry days during the trial', 'the trial did not take place during a school holiday', 'draw up a plan for days with no lessons'],
  ['the boat rental desk', 'groups were taking the wrong sizes of life jacket', 'keep all life jackets behind a locked door', 'mark each storage rack with the sizes it contains', 'more groups put on the right jackets before reaching the boat', 'the equipment collection process is different on holiday weekends', 'test the labelled racks over the next holiday'],
  ['the street tree campaign', 'several recently planted trees were damaged by lawn equipment', 'stop planting trees next to grass', 'place a simple protective ring around young trunks', 'maintenance staff found fewer cuts on the protected trees', 'the rings have not been tested where the ground becomes flooded', 'check the rings after the river rises'],
  ['the appointment service', 'people who worked nights often missed morning reminder calls', 'end telephone reminders altogether', 'let patients choose between a text message and a call', 'more patients confirmed their appointment before the deadline', 'the figures include few patients who share a mobile phone', 'ask those patients which reminder methods are suitable'],
  ['the indoor sports hall', 'new players kept leaving footwear where others might trip', 'charge every player for an individual locker', 'move the storage benches closer to the entrance', 'staff found fewer pairs of shoes on the floor', 'the benches may block the entrance when two teams arrive together', 'check the amount of space at the busiest time'],
  ['the local science fair', 'visitors could not see which demonstrations included live experiments', 'ask each teacher to stage an experiment', 'add the starting times of live sessions to the floor plan', 'more visitors found the demonstrations they came to see', 'school groups were guided by a teacher and may have used the plan differently', 'test whether independent visitors read the signs correctly'],
  ['the winter clothing collection', 'donors brought garments that were unsuitable for immediate use', 'accept new clothing only', 'publish examples of conditions the team can and cannot accept', 'volunteers had to reject fewer bags', 'social media did not reach donors who attended the last collection in person', 'display copies of the examples at the drop-off point'],
  ['the riverside picnic area', 'open containers attracted birds and waste blew out on windy days', 'remove every bin from the site', 'fit the busiest bins with loose lids that close under their own weight', 'staff picked up less rubbish around those bins', 'the measured period included very few outdoor events', 'repeat the observation after a large picnic'],
  ['the music lending service', 'parents did not know how much space different instruments needed at home', 'lend out smaller instruments only', 'let families try full cases in a marked storage space', 'fewer families requested an exchange shortly after borrowing', 'exchanges due to transport problems were not recorded separately', 'ask borrowers why they request an exchange'],
  ['the learning centre', 'students did not notice corrections sent inside long email threads', 'send every student an additional weekly email', 'move the corrections to a clearly marked box at the top of the message', 'more students brought updated work to the next lesson', 'the centre does not know whether students read messages on a phone or a computer', 'test the layout using different screen sizes'],
  ['the beach safety project', 'some visitors did not recognise the flags used to communicate beach conditions', 'introduce a different flag for every risk', 'put a small illustrated explanation at each entrance', 'more visitors could explain where it was safe to swim', 'the signs have not been tested with people arriving after dark', 'check the position of the signs under evening lighting'],
  ['the block book exchange', 'people often tried to remove a book from the shelf while someone else was returning one', 'replace the bookcase with a much wider one', 'separate the returns tray from the borrowing shelf', 'neighbours reported less waiting at the busiest hour', 'many residents were away from the block during the pilot', 'try the layout after the school holidays end'],
];

function projectReport(i: number): Recording {
  const [project, barrier, firstProposal, trial, result, uncertainty, recommendation] = pilotProjects[i];
  const heading = i % 2
    ? `At today's committee meeting, I want to report on a small trial we ran for ${project}. The survey we did last spring got people talking, but we wanted to see what happened when we actually changed one thing.`
    : `Welcome to our community projects briefing. I'll begin with ${project}. Before we decide how to spend the rest of the budget, it's worth looking closely at what the team learned from a small trial.`;

  return [
    `${heading}

Here is how the project started. Staff told us that ${barrier}. The first idea was to ${firstProposal}. I can see why that sounded attractive, but committing to a big change straight away would have made it harder to reverse course if we got it wrong. We agreed instead to ${trial}. The existing arrangement stayed in place everywhere outside the trial. That meant there was something to compare with and it kept the additional work manageable.

After the change, ${result}. I would call this a promising start. Before we draw a firm conclusion, though, remember that ${uncertainty}. That affects how confidently we can apply the result. My proposal for the next stage is to ${recommendation}. We will decide whether to extend the scheme once we have that evidence.`,
    [
      ['What is the main purpose of the briefing?', 'To report on a trial and discuss the next step', ['To explain how members are elected to the committee', 'To recruit volunteers for an unrelated project', 'To announce that an old service has permanently closed'], 'Phần mở nói về “a small trial”. Phần kết đặt điều kiện thu thập thêm dữ liệu trước khi mở rộng.', 'Ý chính'],
      ['What prompted the project?', barrier, [result, uncertainty, 'staff needed to record training hours more accurately'], `“Staff told us that ${barrier}” mô tả vấn đề ban đầu.`, 'Chi tiết'],
      ['What did the team agree to test?', trial, [firstProposal, recommendation, 'keep the old arrangement at every location'], `Sau “We agreed instead to”, người nói nêu thay đổi thực sự được thử nghiệm.`, 'Chi tiết'],
      ['How does the speaker feel about the result?', 'Encouraged, but cautious about drawing a conclusion', ['Disappointed and keen to undo the change', 'Convinced that further checks would be pointless', 'Surprised that there was no change at all'], '“A promising start” thể hiện sự lạc quan, còn “before we draw a firm conclusion” cho thấy cần thận trọng.', 'Thái độ'],
      ['What does the speaker propose doing next?', recommendation, [trial, firstProposal, 'extend the scheme immediately'], `“My proposal for the next stage is to ${recommendation}” nêu bước tiếp theo.`, 'Chi tiết'],
    ],
  ];
}

type Trial = [
  comparison: string, earlyObservation: string, confound: string, repeatMethod: string,
  measure: string, result: string, untested: string,
];

const researchTrials: Trial[] = [
  ['whether a map or a written list works better for a walking trail', 'the map group reached the final stop faster', 'the map group started at the bottom of the hill and had fewer roads to cross', 'give visitors the same starting point and destination', 'the number of times visitors stopped to ask for help', 'the map group asked for help on fewer occasions', 'the trail at night'],
  ['whether changing the size of print affects how easily people find a detail', 'readers found answers in the larger print sooner', 'the larger print was used for much shorter passages', 'give both groups the same passage in different print sizes', 'the time taken to locate a specified sentence', 'the two groups took nearly the same amount of time', 'readers with reduced vision'],
  ['whether illustrations help people assemble a cardboard box', 'the illustrated guide seemed to produce better results', 'the illustrated group was already familiar with the type of box', 'recruit people who had never assembled either version', 'the number of boxes built correctly at the first attempt', 'the illustrated group correctly assembled slightly more boxes', 'more complicated pieces of furniture'],
  ['whether a shorter survey encourages more people to reply', 'more people returned the short survey', 'the short survey arrived at noon and the long one reached people during the night', 'send both versions on the same morning', 'the proportion of completed surveys in each group', 'the two versions had very similar completion rates', 'a population that receives fewer emails'],
  ['whether songs help people remember new names', 'the song group recalled more names at first', 'the song group spent twice as long practising', 'limit both groups to ten minutes of practice', 'the number of names recalled the following morning', 'the song group remembered slightly more names', 'people learning technical terms'],
  ['whether a coloured tray helps people remember their belongings', 'fewer items were left behind beside the coloured trays', 'the coloured trays were used near the door where people passed them on the way out', 'place both kinds of tray in the same area on separate days', 'the number of items still on the trays after closing time', 'the colour made very little difference to the number of forgotten items', 'visitors attending busier events'],
  ['whether a timer changes how often people take a short exercise break', 'staff using a timer stood up more frequently', 'the timer group started in a room with standing desks', 'give each group desks of the same height', 'the number of breaks actually taken during two hours', 'there was little difference between the groups', 'staff working an entire shift'],
  ['whether video captions improve recall of unfamiliar vocabulary', 'the group with captions recalled more definitions', 'that group watched a shorter video with more repetition', 'give both groups the same video and turn captions off in one room', 'how many definitions viewers could explain later', 'the group with captions still recalled more definitions', 'viewers who already know most of the vocabulary'],
  ['whether a short route diagram helps cyclists reach a new meeting place', 'cyclists with the diagram made fewer turns in the wrong direction', 'several people in that group had cycled there before', 'use riders who had never visited the location', 'the number of wrong turns riders recorded during the trip', 'both groups got lost about as often', 'another route with fewer signs'],
  ['whether background sounds affect how people type', 'the quieter room produced fewer typing errors', 'the quieter room was equipped with newer keyboards', 'use the same keyboards and change only the volume of the background sound', 'the number of typos per page', 'the quiet group still made slightly fewer errors', 'people writing in a second language'],
  ['whether warning labels help people choose a recycling container', 'people using the labelled containers sorted waste more accurately', 'those people received an explanation from a member of staff', 'provide the same short introduction to both groups', 'the number of items placed in the wrong container', 'labels helped people make fewer sorting errors', 'containers placed outside in low light'],
  ['whether different paper colours affect how easily people read a notice', 'the cream notices seemed easier to read', 'the cream notices were displayed directly below a window', 'put all notices under identical lighting', 'how many lines people read correctly from a fixed distance', 'print on cream paper and white paper performed almost equally', 'notices with coloured text'],
  ['whether an example helps people complete a room booking form', 'requests made with the example contained fewer mistakes', 'only experienced room users saw the example', 'recruit first-time bookers for both groups', 'the number of forms returned for correction', 'fewer forms needed correction when an example was provided', 'forms for several rooms at once'],
  ['whether a quick demonstration helps a learner tie a basic knot', 'viewers who watched the demonstration finished sooner', 'the demonstration group practised with a thicker rope', 'give both groups the same rope before the activity', 'the number of safe knots completed in five minutes', 'the demonstration group produced more correct knots', 'people working in cold weather with gloves'],
  ['whether brief pauses help people recall information from a lecture', 'listeners who heard pauses recalled more dates', 'the paused recording used a clearer microphone', 'play the same high-quality recording with pauses added to one version', 'the number of dates listeners recalled after lunch', 'the paused and continuous recordings performed very similarly', 'listeners hearing the talk online'],
  ['whether two smaller signs work better than one large sign at a junction', 'people reading the smaller signs reached the exit more often', 'the two smaller signs were placed beside a familiar landmark', 'use exactly the same position for both sign arrangements on different days', 'the number of visitors reaching the correct exit without speaking to staff', 'the large sign worked just as well', 'times when both directions are crowded'],
  ['whether a swatch or a colour name helps staff file fabric samples', 'people who used the swatch system filed more samples correctly', 'the swatch group worked with brighter colours', 'give both groups samples from the same range of colours', 'the proportion of samples put into the correct drawer', 'the swatch system still produced fewer filing mistakes', 'working with fabrics under artificial light'],
  ['whether a price displayed per portion changes shopping decisions', 'more shoppers chose the lower-priced option when portion prices were shown', 'the sign for the lower-priced option used a larger typeface', 'print the two offers in the same type and size', 'the proportion of shoppers who selected the cheaper portion', 'the portion label still helped shoppers identify the lower price', 'people buying more than two portions'],
  ['whether a checklist helps staff close a room at the end of the day', 'workers left fewer lights on when they used a checklist', 'the checklist group closed the room while a supervisor was nearby', 'ask the supervisor to leave before both groups close the room', 'how many required tasks were forgotten', 'the checklist reduced the number of missed tasks', 'a larger building with several exits'],
  ['whether practice questions help people listen to an interview', 'learners who saw questions in advance understood more of the interview', 'the questions group included more people who knew the subject', 'recruit two comparable groups who are new to the subject', 'the number of correct answers about details of the interview', 'prior questions still led to slightly higher scores', 'an interview with several speakers'],
  ['whether installing a low shelf changes how children use a reading corner', 'children borrowed more books from the low shelf', 'the lower shelves held books with more colourful covers', 'put the same collection on shelves of both heights in turn', 'how many children took a book without asking for help', 'more children borrowed independently from the lower shelf', 'shelves shared by children of different ages'],
  ['whether a spoken reminder helps people bring the right tools', 'people who heard the reminder arrived with more of the right equipment', 'a second email was sent to those people a day before the session', 'give both groups one email and add a spoken reminder for just one group', 'how many required items each participant brought', 'the spoken reminder group brought slightly more of the right items', 'people taking part in a completely online event'],
  ['whether arrows or short labels help visitors use a self-service machine', 'visitors with arrow labels needed less help', 'that group used a model with a larger touchscreen', 'use machines of the same model for both types of instruction', 'the number of times a visitor asked someone for help', 'users of either label type needed about the same help', 'machines operated from a seated position'],
  ['whether a reminder card improves how customers store seedlings', 'people with the card returned fewer wilted plants', 'that group took home plants that needed less water', 'distribute the same kind of seedling to both groups', 'the number of seedlings that still looked healthy after a week', 'more plants remained healthy in the group given the card', 'plants that require a different watering routine'],
  ['whether showing a diagram makes a recipe easier to follow', 'people working with the diagram finished faster', 'the first group already had more cooking experience', 'recruit only beginners and randomly hand out each recipe version', 'the time each person took to finish the recipe', 'the diagram still helped people finish a little sooner', 'recipes that require several pans'],
  ['whether handwritten numbers are as readable as typed labels', 'people read more typed numbers correctly', 'typed labels were the only ones written in strong black ink', 'make both label types black on the same white paper', 'the number of labels someone could identify correctly in a minute', 'typed and handwritten numbers came out nearly equal', 'faded labels exposed to sunlight'],
  ['whether a live demonstration makes a safety briefing clearer', 'people who saw the demonstration remembered more safety steps', 'the demonstration was given after the morning coffee break', 'schedule both types of briefing immediately after the same kind of break', 'how many steps participants could recall in the correct order', 'demonstration viewers still recalled the order more often', 'staff with long experience of the procedure'],
  ['whether recording a rehearsal helps musicians notice changes in speed', 'people who listened to a recording corrected the speed more accurately', 'the group that listened to a recording had a longer rehearsal', 'give both groups the same rehearsal time', 'how many passages musicians played at the agreed speed', 'musicians who heard the recording got the speed right more often', 'groups that are learning a piece for the first time'],
  ['whether front and back cover summaries help readers choose a relevant book', 'readers with a front cover summary found a suitable book sooner', 'the front cover group sorted a smaller collection of books', 'give each group the same number of titles to consider', 'the time taken to identify a book on the target subject', 'the front cover helped only a little', 'books aimed at readers under ten'],
  ['whether giving customers an estimated waiting time changes their experience', 'people given an estimated time complained less often', 'that group also spent fewer minutes in the queue', 'organise waiting groups of the same size and keep service speed constant', 'the number of people who asked when they would be seen', 'people given an estimate asked fewer questions about delays', 'long queues at a different service counter'],
];

function researchTalk(i: number): Recording {
  const [comparison, earlyObservation, confound, repeatMethod, measure, result, untested] = researchTrials[i];
  const introduction = i % 2
    ? `Let me tell you about a mistake my research group nearly made. We wanted to find out ${comparison}. When we looked at the first set of figures, the answer seemed clear enough.`
    : `In a good study, it pays to check what else might explain an interesting result. I'll use our small experiment as an example. We were looking at ${comparison}.`;

  return [
    `${introduction} In the first attempt, ${earlyObservation}. It would have been tempting to write up the result immediately. However, a colleague pointed out that ${confound}. That additional difference could have produced the pattern, even if our own change had no effect.

We repeated the trial. This time we decided to ${repeatMethod}. We agreed that the main figure we would use to judge the result was ${measure}. Choosing that before the trial meant that we would not end up looking through lots of figures afterwards and selecting the one that told the most convincing story. When we finally checked the second set of figures, we found that ${result}.

I still would not say this settles the question completely. For example, we have not used this design to study ${untested}. What we know now is based on a fairer comparison. That is worth a great deal, even without a dramatic result.`,
    [
      ['What did the researchers observe before the second trial?', earlyObservation, ['there was no apparent difference between the groups', 'neither group was able to finish the initial trial', 'the groups had been assigned equal scores before starting'], `Sau “In the first attempt”, người nói nêu quan sát ban đầu: ${earlyObservation}.`, 'Chi tiết'],
      ['Why did the speaker question the initial result?', confound, ['The participants had not been told whether to come back', 'The study already included too many independent sites', 'The first figures could no longer be found'], `Một khác biệt ngoài yếu tố cần thử được nêu sau “a colleague pointed out that”: ${confound}.`, 'Suy luận'],
      ['What was used as the main measure in the repeated trial?', measure, ['the number of invitations that went unanswered', 'the total cost of preparing the study', 'the participants’ opinion of the study organiser'], `Cụm “the main figure we would use to judge the result” dẫn đến thước đo ${measure}.`, 'Chi tiết'],
      ['Why did they choose their main measure in advance?', 'To avoid picking the most persuasive figure after seeing the data', ['To tell participants how to achieve a high score', 'To show that the first conclusion had been correct', 'To make it possible to skip the second trial'], '“Selecting the one that told the most convincing story” là nguy cơ họ muốn tránh khi xem số liệu sau thử nghiệm.', 'Mục đích'],
      ['Which idea about research does the speaker emphasise?', 'A fair comparison can be more useful than an impressive result', ['An initial observation is usually enough to prove a hypothesis', 'A project should always produce a striking result to be worthwhile', 'A study is only valuable if it covers every possible setting'], 'Kết bài nhấn mạnh “a fairer comparison”, kể cả “without a dramatic result”.', 'Ý chính'],
    ],
  ];
}

type Lesson = [
  activity: string, oldHabit: string, failure: string, change: string,
  example: string, improvement: string, exception: string,
];

const classroomLessons: Lesson[] = [
  ['checking a bicycle before a ride', 'inspect whatever part we happen to notice first', 'people sometimes miss a wheel that has not been secured', 'follow the same inspection route from front wheel to rear wheel', 'look at the front wheel, then work along the frame before moving to the back wheel', 'it is easier to remember where you stopped if someone interrupts you', 'a new sound that appears as soon as you start to ride still needs a separate check'],
  ['planning a short presentation', 'write all of the slides before choosing the message', 'the presentation gives the audience lots of facts but no clear point', 'write the idea the audience should remember in a single sentence', 'plan three pieces of evidence that support that sentence before opening the slide editor', 'you can decide more quickly which details to leave out', 'an assigned presentation may also have to cover several specified questions'],
  ['practising pronunciation', 'repeat a long sentence as fast as a fluent speaker', 'you repeat the same unclear syllable without realising it', 'practise a short chunk slowly before returning to the whole sentence', 'mark where the speaker places the stress and record yourself saying just those few words', 'you can compare one specific sound or stress pattern at a time', 'some connected speech only becomes clear when you put the chunk back in context'],
  ['taking field notes', 'write down an explanation immediately after you see something', 'it becomes difficult to separate what you observed from what you guessed', 'keep observations and possible explanations in two clearly marked columns', 'write that several birds left a tree in one column and list a possible cause in the other', 'other readers can check what your interpretation is based on', 'you may need to note an urgent risk before you have time to fill in both columns'],
  ['learning a short piece of music', 'start from the first line every time a note goes wrong', 'the opening becomes familiar but the difficult part gets little practice', 'begin each practice session at an awkward transition', 'play the last two notes of one line and the first notes of the next line slowly', 'practice time goes to the section that most needs it', 'a full run-through is still useful when you are preparing for a performance'],
  ['checking a fact before sharing it', 'trust the first article to use a convincing headline', 'a confident account can hide a weak or incomplete source', 'look for the original source of the specific claim', 'find the actual survey and read who took part before sharing a headline about its results', 'you can check whether the summary makes a broader claim than the evidence supports', 'for some older claims the original source may no longer be available'],
  ['running a group meeting', 'start with the topics that are easiest to talk about', 'the group runs out of time before it reaches the decisions', 'put decisions that other work depends on near the top of the agenda', 'agree the event date before discussing the design of its invitation', 'the conversation spends more time on choices that matter for the next step', 'a serious new issue may need to move ahead of the published agenda'],
  ['organising shared digital files', 'save each updated draft under the name final', 'people edit different copies because they cannot tell which one is current', 'agree on one naming convention that shows the date and version', 'mark a revised timetable with a date before moving its old copy to an archive folder', 'team members can identify the newest version much faster', 'some files need to keep their exact original names for use in another system'],
  ['designing a sign for a public building', 'choose a colour and font before deciding who needs the sign', 'the sign looks good close up but may fail from the direction people actually approach', 'start by checking how people pass through the space', 'stand at the door where a first-time visitor will look for the main staircase', 'you can place the words where people need to make a decision', 'you need permission before attaching a permanent sign to some surfaces'],
  ['managing a small events budget', 'spend a little from each category as you go', 'small costs build up and leave too little money for something essential', 'hold back money for essential costs before considering optional purchases', 'reserve enough for the venue and equipment before looking at table decorations', 'you know how much you can safely spend on extras', 'the plan needs reviewing if a confirmed price changes unexpectedly'],
  ['practising a foreign language conversation', 'memorise a complete exchange word for word', 'the learner cannot continue when a partner gives a different answer', 'remember useful expressions for asking questions and checking meaning', 'practise two ways of asking for clarification with three different partners', 'the same expressions can help in a wider range of conversations', 'formal greetings may still have a set wording in some situations'],
  ['looking for a bug in a spreadsheet', 'change every formula that seems suspicious', 'several changes make it difficult to see which one corrected the total', 'trace one incorrect number back through the calculations', 'choose one row and check the value at each step before editing a formula', 'you can describe which edit actually resolved the error', 'copying the original file is useful if several people are editing at the same time'],
  ['interviewing someone about a service', 'begin by naming the problems you expect to hear about', 'the interviewee starts repeating your own examples', 'ask for a particular recent experience before offering prompts', 'ask the person to describe their last visit from arrival to departure', 'participants are more likely to bring up details you did not anticipate', 'someone who cannot remember a visit may still need a neutral prompt'],
  ['editing an instructional video', 'try to cut the same amount of time from every section', 'one important instruction can become too short to follow', 'protect the steps viewers need in order to complete the task', 'keep the close-up of a tricky switch and shorten the introduction instead', 'the result can be shorter without becoming harder to use', 'safety notices may need to stay on screen for a specified time'],
  ['setting up an outdoor display', 'arrange everything for the view you get when standing behind the table', 'visitors see the backs of labels and cannot tell where to begin', 'check the display from the places where visitors actually arrive', 'walk in from each side of the square before opening the stall', 'you can catch blocked signs and missing directions early', 'high winds may require moving the whole display even after a good layout test'],
  ['using feedback on a draft', 'fix every small spelling error before reading the main comments', 'you can spend time polishing a paragraph you decide to remove later', 'decide the large structural changes before editing individual sentences', 'move the example next to its claim before changing the punctuation', 'sentence-level edits are more likely to survive into the next draft', 'a spellcheck can still help when unclear wording prevents someone understanding a comment'],
  ['leading a group walk', 'let the strongest walker set the first pace', 'the group stretches out and some people miss instructions at junctions', 'set a pace the group can sustain and agree where to wait', 'pause before each crossing so that everyone hears the next instruction', 'the group is more likely to stay together', 'you still need to adapt the pace as the slope or weather changes'],
  ['choosing books for a community shelf', 'buy more of whatever the regular visitors request first', 'quiet visitors may never see books that appeal to them', 'ask what people were looking for as well as what they borrowed', 'leave a short request slip near the exit for people who leave empty-handed', 'you hear from some people your borrowing records do not capture', 'you still have to weigh up availability and cost before buying a title'],
  ['training new reception staff', 'give a long tour and explain every process on the first morning', 'people forget routine actions by the time they have to perform them', 'demonstrate a real task and let the new person try it shortly afterwards', 'show how to check a visitor in and let the trainee repeat the steps with a colleague', 'the trainee can ask a question about the precise part they find difficult', 'sensitive records should never be used in a practice exercise'],
  ['keeping score in a team challenge', 'give points for the easiest result to count', 'teams change their behaviour to collect points without meeting the aim', 'check whether the score rewards the skill you actually want to teach', 'in a proofreading game, count correct changes as well as mistakes the player introduced', 'a high score is more likely to reflect real progress', 'some useful skills are difficult to represent in a single number'],
  ['helping a shop plan stock', 'order the same quantity whenever the previous batch sells out', 'a sell-out can hide how many customers went away without the product', 'record requests after stock runs out as well as completed sales', 'leave a simple tally behind the counter for the first two days after the shelves empty', 'the order can account for demand that never appeared on the till', 'a short burst of interest after an event may not continue'],
  ['studying several related topics', 'finish one long block of practice before touching another topic', 'the correct approach feels obvious only because every exercise is similar', 'mix a few related kinds of question once you know their basics', 'try a set of six questions that require you to choose between three methods', 'you practise recognising when a method is appropriate', 'a learner who has never seen a method may need a short focused block first'],
  ['reporting a fault in a shared room', 'tell the next person that something is broken and leave', 'the repair team has to guess where and when the problem occurred', 'record exactly what happened and what did not happen', 'note which light failed to switch on and whether nearby lights still worked', 'the team knows where to begin checking', 'an immediate risk still has to be reported urgently'],
  ['reading a long article for a specific detail', 'read each sentence at the same speed from the beginning', 'you use most of the available time before you find the relevant section', 'scan headings and distinctive words before reading closely', 'locate the section about travel costs before comparing the two prices', 'you can save detailed reading for the part that answers the question', 'the author may use synonyms rather than the exact words in your question'],
  ['receiving deliveries with a small team', 'leave all boxes unopened until the last delivery arrives', 'a missing or incorrect item is discovered too late to replace it quickly', 'check the list against each delivery while it is still easy to contact the driver', 'compare the number on the labelled box with the packing list at the door', 'the team can report a mismatch sooner', 'damaged boxes should be handled according to the supplier’s instructions'],
  ['making a classroom display accessible', 'fit as many complete descriptions as the board will hold', 'someone who reads slowly cannot find the key information', 'put a short plain-language summary at the start of each section', 'give a one-sentence overview before adding supporting details underneath', 'readers can decide where to spend their time', 'some terms still need a definition or a picture to be clear'],
  ['planting a small container garden', 'choose plants only for how they look at the shop', 'several plants end up in places where they cannot get suitable light', 'observe the light in each planned location before you choose a plant', 'check the windowsill early in the morning and again late in the afternoon', 'you can make a more informed match between the plant and the site', 'light levels can change with the season'],
  ['writing directions for a software task', 'write what you remember doing the last time you used the program', 'a step that feels automatic to an experienced user gets left out', 'watch a new user follow the directions without helping them', 'notice where the reader looks after the instruction to open a file', 'you find ambiguous steps before many people use the directions', 'the directions may need revising when the program changes'],
  ['choosing times for a community course', 'ask existing attendees to vote on a more convenient time', 'people who cannot come at all never get a chance to answer', 'include people who asked about the course and then did not enrol', 'send a short question about available times to people on the enquiry list', 'you learn about groups the current timetable has excluded', 'some people with a busy schedule may still never reply'],
  ['describing changes in a weekly report', 'list activities in the order in which they happened', 'the reader has to work hard to find out what changed', 'organise the report around a few decisions and outcomes', 'state that the opening time moved before listing the meetings where it was discussed', 'a busy reader can act on the information more quickly', 'a time-ordered record can still be useful when someone needs to investigate a delay'],
];

function classroomTalk(i: number): Recording {
  const [activity, oldHabit, failure, change, example, improvement, exception] = classroomLessons[i];
  const opening = i % 2
    ? `If you have ever spent extra time ${activity} and still ended up repeating the same mistake, today's session is for you. I'll share a routine you can try and explain when it needs adapting.`
    : `Today we're talking about ${activity}. Many people here are already familiar with the basic task. What I'd like to do is show you a small change in routine that can make a difference.`;

  return [
    `${opening} A surprisingly common habit is to ${oldHabit}. It feels efficient in the moment, especially when other people are waiting. But there is a cost: ${failure}. When I see that happening, I slow down and ${change}.

Let me make that a little more concrete. In a practice session I might ${example}. To let beginners see how the routine works, I tell them what I am paying attention to while they watch. That has a practical benefit: ${improvement}. The aim is to spend time on the right part of the job, and that gets easier as you practise.

Here is one qualification. The method is a helpful starting point, but ${exception}. So don't worry if you occasionally need to adapt the routine. For next week's session, I would like you to bring in an example from your own experience. Tell us which part of the routine helped you most, and which part you would change.`,
    [
      ['What is a drawback of the common habit?', failure, [improvement, 'it makes the task too expensive for most people', 'it can only be used during a classroom lesson'], `Sau “But there is a cost”, người nói nêu nhược điểm của thói quen cũ: ${failure}.`, 'Chi tiết'],
      ['What change does the tutor recommend?', change, [oldHabit, 'let someone else complete every difficult part', 'keep practising exactly as before'], `Câu “I slow down and ${change}” chứa hành động được khuyên.`, 'Chi tiết'],
      ['Why does the speaker describe a practice session?', 'To illustrate how to apply the new routine', ['To tell a story about how the class first met', 'To describe the assessment that determines final marks', 'To show that the original habit works without problems'], '“Let me make that a little more concrete” chuyển từ lời khuyên chung sang ví dụ áp dụng.', 'Mục đích'],
      ['What point is illustrated by the qualification near the end?', 'There are situations in which the method has to be adapted', ['Participants should avoid trying the method outside class', 'Benefits are only possible when someone else is watching', 'The technique has already been tested in every situation'], `“A helpful starting point, but ${exception}” nêu giới hạn của cách làm.`, 'Suy luận'],
      ['What should participants bring to the next session?', 'An example showing how the routine worked for them', ['A corrected copy of the tutor’s instructions', 'A list of formal rules found online', 'A recording of someone else’s class'], '“Bring in an example from your own experience” nói rõ việc chuẩn bị cho buổi học sau.', 'Chi tiết'],
    ],
  ];
}

export function getListening(examId: number): ExerciseGroup[] {
  if (!Number.isInteger(examId) || examId < 1) return [];

  const index = examId - 1;
  const additional = getExtraRecordings(examId);
  if (!additional && index >= pilotProjects.length) return [];

  const recordingsByPart = additional ?? [
    shortMessages(index).filter((_, position) => position !== index % 10 && position !== (index + 5) % 10),
    conversations(index),
    [projectReport(index), researchTalk(index), classroomTalk(index)],
  ];
  const titles = ['Thông báo và trao đổi ngắn', 'Hội thoại', 'Bài nói và bài giảng'];

  return recordingsByPart.flatMap((recordings, partIndex) => {
    const tracks = recordings.map((recording, ordinal) => ({ recording, ordinal }));
    const selected = !additional && partIndex === 1 ? tracks.filter(({ ordinal }) => ordinal !== index % 4) : tracks;
    return selected.map(({ recording: [script, questions], ordinal }, groupIndex) => {
      const id = `l${examId}-p${partIndex + 1}-${ordinal + 1}`;
      return {
        id,
        title: `Phần ${partIndex + 1} · ${titles[partIndex]} ${groupIndex + 1}`,
        text: script,
        questions: questions.map(([prompt, correct, distractors, explanation, tag], questionIndex) => {
          const answer = (index + partIndex + groupIndex * 3 + questionIndex * 7) % 4;
          const options = [...distractors];
          options.splice(answer, 0, correct);
          return { id: `${id}-q${questionIndex + 1}`, prompt, options, answer, explanation, tag };
        }),
      };
    });
  });
}
