/** Turns what someone typed into YYYY-MM-DD, or null if there is no such day. */
export function toDate(day: string, month: string, year: string) {
  const text = [year.padStart(4, '0'), month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(`${text}T00:00:00Z`);
  const exists = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
  return exists ? text : null;
}

/** Whether someone born on this date (YYYY-MM-DD) is 18 in Lahore, which is 5 hours ahead of UTC. */
export function isAdult(dateOfBirth: string) {
  const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const turns18 = `${Number(dateOfBirth.slice(0, 4)) + 18}`.padStart(4, '0') + dateOfBirth.slice(4);
  return turns18 <= today;
}
