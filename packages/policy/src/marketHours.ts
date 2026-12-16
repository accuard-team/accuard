/**
 * Which US equity session a moment falls in, for the stock-token rules.
 *
 * Sessions, in US Eastern time, as Robinhood and NYSE run them:
 *   regular    09:30-16:00 on trading days (09:30-13:00 on early-close days)
 *   extended   04:00-09:30 and 16:00-20:00 (13:00-17:00 after an early close)
 *   overnight  20:00 the evening before a trading day until 04:00 on it
 *              (so Sunday night is open, Friday night and holiday eves are not)
 *   closed     everything else: weekends, holidays
 *
 * Holidays and early closes: https://www.nyse.com/markets/hours-calendars, read 2026-12-15.
 * The calendar ends with 2027. After that every weekday counts as a trading day and the session
 * is marked `calendarExpired`, so the firewall says it is guessing.
 */

export type Session = 'regular' | 'extended' | 'overnight' | 'closed';

export interface SessionInfo {
  session: Session;
  /** Eastern-time date (YYYY-MM-DD) and minute of the day the session was read at. */
  date: string;
  minute: number;
  /** True when the date is past the end of the holiday calendar below. */
  calendarExpired: boolean;
}

const HOLIDAYS = new Set([
  // 2026
  '2026-01-01',
  '2026-01-19',
  '2026-02-16',
  '2026-04-03',
  '2026-05-25',
  '2026-06-19',
  '2026-07-03',
  '2026-09-07',
  '2026-11-26',
  '2026-12-25',
  // 2027
  '2027-01-01',
  '2027-01-18',
  '2027-02-15',
  '2027-03-26',
  '2027-05-31',
  '2027-06-18',
  '2027-07-05',
  '2027-09-06',
  '2027-11-25',
  '2027-12-24',
]);
const EARLY_CLOSES = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);
const CALENDAR_END = '2027-12-31';

const ET = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

function eastern(ms: number): { date: string; weekday: string; minute: number } {
  const parts = Object.fromEntries(ET.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return {
    date: `${parts['year']}-${parts['month']}-${parts['day']}`,
    weekday: parts['weekday'] ?? '',
    minute: Number(parts['hour']) * 60 + Number(parts['minute']),
  };
}

/** The calendar date one day later, as YYYY-MM-DD. */
function nextDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
}

export function isTradingDay(date: string): boolean {
  const day = weekdayOf(date);
  return day !== 0 && day !== 6 && !HOLIDAYS.has(date);
}

const at = (h: number, m = 0) => h * 60 + m;

export function marketSession(ms: number): SessionInfo {
  const { date, minute } = eastern(ms);
  const calendarExpired = date > CALENDAR_END;
  const info = (session: Session): SessionInfo => ({ session, date, minute, calendarExpired });

  if (minute >= at(20)) {
    // Evening: the overnight session of the next day, if that day trades.
    return info(isTradingDay(nextDate(date)) ? 'overnight' : 'closed');
  }
  if (!isTradingDay(date)) return info('closed');
  if (minute < at(4)) return info('overnight');

  const early = EARLY_CLOSES.has(date);
  const close = early ? at(13) : at(16);
  const lateEnd = early ? at(17) : at(20);
  if (minute < at(9, 30)) return info('extended');
  if (minute < close) return info('regular');
  if (minute < lateEnd) return info('extended');
  return info('closed');
}
