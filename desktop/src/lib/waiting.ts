// «In attesa»: the person waits for an answer to a message. It is the backend's follow-up reminder (model.rs,
// `is_waiting`; scheduler.rs): the message leaves the inbox, an answer in its conversation ends the wait by itself,
// and with no answer by the day of the reminder it comes back to the top of the inbox.

/** After how many days without an answer the message comes back. */
export const FOLLOW_UP_DAYS = 3;

/** The day of the follow-up as the backend reads a date (YYYY-MM-DD, 9:00 of that day in the person's zone). */
export function followUpDate(days = FOLLOW_UP_DAYS, from = new Date()): string {
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}
