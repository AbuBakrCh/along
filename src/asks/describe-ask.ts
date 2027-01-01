import type { AskSummary } from '@/server/operations';

/** Every time in the app is Lahore's, wherever the phone is. */
export const inLahore = { timeZone: 'Asia/Karachi' } as const;
const oneDay = 24 * 60 * 60 * 1000;

const dayOf = (moment: Date) =>
  moment.toLocaleDateString('en-GB', {
    ...inLahore,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

/** A moment as people in Lahore would say it, such as "Tomorrow, 7:00 pm". */
export function describeMoment(moment: Date) {
  const now = new Date();
  let day = dayOf(moment);
  if (day === dayOf(now)) day = 'Today';
  else if (day === dayOf(new Date(now.getTime() + oneDay))) day = 'Tomorrow';
  const time = moment.toLocaleTimeString('en-GB', {
    ...inLahore,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${day}, ${time}`;
}

export const describeWhen = (ask: Pick<AskSummary, 'kind' | 'starts_at'>) =>
  ask.kind === 'Ongoing' ? 'Ongoing' : describeMoment(new Date(ask.starts_at));

export const describeWhere = (ask: Pick<AskSummary, 'online' | 'neighbourhood'>) =>
  ask.online ? 'Online' : ask.neighbourhood;

export const describeBuddies = ({ buddies_needed: needed }: Pick<AskSummary, 'buddies_needed'>) =>
  needed === 1 ? '1 Buddy needed' : `${needed} Buddies needed`;
