const dayMs = 86_400_000;
const vietnamCalendar = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: 'numeric', day: 'numeric' });

export const calendarDate = (day: number) => new Date(day * dayMs);

export function vietnamDay(timestamp: number) {
  const parts = vietnamCalendar.formatToParts(timestamp);
  const part = (key: string) => Number(parts.find(({ type }) => type === key)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / dayMs;
}

export function calendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return date.getTime() / dayMs;
}
