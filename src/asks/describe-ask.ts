import type { AskStatus, AskSummary, MyAsk } from '@/server/operations';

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

/** A time of day in Lahore, such as "7:00 pm". */
export const describeTime = (moment: Date) =>
  moment.toLocaleTimeString('en-GB', {
    ...inLahore,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

/** A moment as people in Lahore would say it, such as "Tomorrow, 7:00 pm". */
export function describeMoment(moment: Date) {
  const now = new Date();
  let day = dayOf(moment);
  if (day === dayOf(now)) day = 'Today';
  else if (day === dayOf(new Date(now.getTime() + oneDay))) day = 'Tomorrow';
  return `${day}, ${describeTime(moment)}`;
}

export const describeWhen = (ask: Pick<AskSummary, 'kind' | 'starts_at'>) =>
  ask.kind === 'Ongoing' ? 'Ongoing' : describeMoment(new Date(ask.starts_at));

/** What's known of an Ask's place. Someone's own Asks come without a distance. */
export type AskPlace = Pick<AskSummary, 'online' | 'neighbourhood'> & {
  distance_km?: number | null;
};

/** An Ask's place, such as "Gulberg, about 4 km". */
export function describeWhere({ online, neighbourhood, distance_km: distance }: AskPlace) {
  if (online) return 'Online';
  if (distance == null) return neighbourhood;
  return distance === 0 ? `${neighbourhood}, near you` : `${neighbourhood}, about ${distance} km`;
}

export const describeBuddies = ({ buddies_needed: needed }: Pick<AskSummary, 'buddies_needed'>) =>
  needed === 1 ? '1 Buddy needed' : `${needed} Buddies needed`;

const describeStatus: Record<Exclude<AskStatus, 'Active'>, string> = {
  Closed: 'Closed',
  Past: 'Already started',
  Expired: 'No longer in the Feed',
};

/** Whether an Ask still needs Buddies, or why it isn't open. */
export const describeSpots = (ask: Pick<MyAsk, 'status' | 'buddies_needed'>) =>
  ask.status === 'Active' ? describeBuddies(ask) : describeStatus[ask.status];

/** How long an Ongoing Ask has left in the Feed, or null if that doesn't apply. */
export function describeExpiry({ status, expires_at: expiresAt }: MyAsk) {
  if (!expiresAt || (status !== 'Active' && status !== 'Expired')) return null;
  const moment = describeMoment(new Date(expiresAt));
  return status === 'Active' ? `In the Feed until ${moment}` : 'Renew it to put it back in the Feed';
}

/** An Ask's age limits. Either is null if there's none at that end. */
type AgeLimits = { youngest_age: number | null; oldest_age: number | null };

/** The ages an Ask is limited to, such as "20 to 30", or null if any will do. */
export function describeAges({ youngest_age: youngest, oldest_age: oldest }: AgeLimits) {
  if (youngest == null && oldest == null) return null;
  if (oldest == null) return `${youngest} and over`;
  if (youngest == null) return `Up to ${oldest}`;
  return youngest === oldest ? `${youngest} only` : `${youngest} to ${oldest}`;
}
