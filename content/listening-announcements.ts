export const listeningAnnouncementText = {
  'announcement-1-1.mp3': 'Part one. Questions one to eight. You will hear eight short recordings. Answer one question for each recording.\nQuestion one.',
  'announcement-2-2.mp3': 'Question two.',
  'announcement-3-3.mp3': 'Question three.',
  'announcement-4-4.mp3': 'Question four.',
  'announcement-5-5.mp3': 'Question five.',
  'announcement-6-6.mp3': 'Question six.',
  'announcement-7-7.mp3': 'Question seven.',
  'announcement-8-8.mp3': 'Question eight.',
  'announcement-9-12.mp3': 'Part two. Questions nine to twenty. You will hear three conversations. Answer four questions for each conversation.\nQuestions nine to twelve.',
  'announcement-13-16.mp3': 'Questions thirteen to sixteen.',
  'announcement-17-20.mp3': 'Questions seventeen to twenty.',
  'announcement-21-25.mp3': 'Part three. Questions twenty-one to thirty-five. You will hear three talks. Answer five questions for each talk.\nQuestions twenty-one to twenty-five.',
  'announcement-26-30.mp3': 'Questions twenty-six to thirty.',
  'announcement-31-35.mp3': 'Questions thirty-one to thirty-five.',
} as const;

export function listeningAnnouncementPath(firstQuestion: number, lastQuestion: number): string | undefined {
  const file = `announcement-${firstQuestion}-${lastQuestion}.mp3`;
  return Object.hasOwn(listeningAnnouncementText, file) ? `/audio/${file}` : undefined;
}
