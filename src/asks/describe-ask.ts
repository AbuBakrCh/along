import { isVerified } from '@/profile/is-verified';
import type {
  AskPage,
  AskStatus,
  AskSummary,
  JoinRequestStatus,
  MyAsk,
  MyProfile,
} from '@/server/operations';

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

/** A moment that may be months away, or ago, such as "8 January 2027, 7:00 pm". */
export const describeDateAndTime = (moment: Date) =>
  `${moment.toLocaleDateString('en-GB', { ...inLahore, dateStyle: 'long' })}, ${describeTime(moment)}`;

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

/** Whether an Ask has all the Buddies it needs. */
export const isFull = (ask: Pick<AskSummary, 'spots_left'>) => ask.spots_left < 1;

/** Whether an Ask is a One-off Ask whose time has come, even if it was closed before. */
export const hasStarted = (ask: Pick<AskSummary, 'kind' | 'starts_at'>) =>
  ask.kind === 'One-off' && new Date(ask.starts_at) <= new Date();

/** How many more Buddies an Ask needs. */
export function describeBuddies(ask: Pick<AskSummary, 'spots_left'>) {
  const left = ask.spots_left;
  if (isFull(ask)) return 'Full';
  return left === 1 ? '1 Buddy needed' : `${left} Buddies needed`;
}

const statusNames: Record<Exclude<AskStatus, 'Active'>, string> = {
  Cancelled: 'Cancelled',
  Removed: 'Removed by Along',
  Hidden: 'Hidden while we check it',
  Closed: 'Closed',
  Past: 'Already started',
  Expired: 'No longer in the Feed',
};

/** Whether an Ask still needs Buddies, or why it isn't open. */
export const describeSpots = (ask: Pick<MyAsk, 'status' | 'spots_left'>) =>
  ask.status === 'Active' ? describeBuddies(ask) : statusNames[ask.status];

/** Whether an Ask isn't happening any more for anyone, so that nobody is a Buddy in it. */
export const hasEnded = (ask: AskStatus) => ask === 'Cancelled' || ask === 'Removed';

/** Whether a Join Request makes the person who sent it a current Buddy. */
export const isBuddy = (joinRequest: JoinRequestStatus | null, ask: AskStatus) =>
  joinRequest === 'Accepted' && !hasEnded(ask);

/** Why an Ask that `hasEnded` isn't happening, or null for any other. No name means it was their own. */
export function describeEnding(ask: AskStatus, askerFirstName?: string) {
  if (ask === 'Cancelled') return `${askerFirstName ?? 'You'} cancelled this Ask`;
  if (ask === 'Removed') return 'Along removed this Ask';
  return null;
}

/** What became of a Join Request, as the person who sent it sees it. */
export const joinRequestStatuses = {
  Waiting: 'Join Request waiting',
  Accepted: 'You’re a Buddy',
  Declined: 'Join Request declined',
  Withdrawn: 'Join Request withdrawn',
  Left: 'You left',
  Removed: 'You were removed',
} as const satisfies Record<JoinRequestStatus, string>;

/**
 * What became of the person's Join Request to an Ask in the Feed, or how many more Buddies
 * it needs if they have none or could send another.
 */
export const describeJoinRequestOrSpots = (
  ask: Pick<AskSummary, 'spots_left'> & { join_request_status: JoinRequestStatus | null },
) =>
  ask.join_request_status === null || ['Withdrawn', 'Left'].includes(ask.join_request_status)
    ? describeBuddies(ask)
    : joinRequestStatuses[ask.join_request_status];

/** How long an Ongoing Ask has left in the Feed, or its chat if it's full or closed. */
export function describeExpiry(ask: MyAsk) {
  const expiry = describeMoment(new Date(ask.expires_at));
  if (ask.status === 'Closed') {
    return new Date(ask.expires_at) > new Date()
      ? `Its chat is open until ${expiry}.`
      : 'Its chat is read-only.';
  }
  if (ask.status === 'Expired') {
    return isFull(ask) ? 'Renew it to open its chat again' : 'Renew it to put it back in the Feed';
  }
  return isFull(ask)
    ? `Not in the Feed while it’s full. Its chat is open until ${expiry}.`
    : `In the Feed until ${expiry}`;
}

/** What becomes of an Ongoing Ask's chat if its Asker closes it now. */
export const describeChatOnceClosed = (ask: MyAsk) =>
  ask.status === 'Expired'
    ? 'The chat stays read-only, as you can’t renew a closed Ask.'
    : `The chat stays open until ${describeMoment(new Date(ask.expires_at))}.`;

/** Said of a Verified-only Ask wherever it's listed for people who could join it. */
export const blueCheckNeeded = 'Blue check needed to join';

/** Whether someone has to get the blue check before they can join an Ask. */
export const mustGetBlueCheck = (
  ask: Pick<AskPage, 'verified_only'>,
  profile: Pick<MyProfile, 'phone_number'> | null,
) => ask.verified_only && !isVerified(profile);

/** An Ask's age limits. Either is null if there's none at that end. */
type AgeLimits = { youngest_age: number | null; oldest_age: number | null };

/** The ages an Ask is limited to, such as "20 to 30", or null if any will do. */
export function describeAges({ youngest_age: youngest, oldest_age: oldest }: AgeLimits) {
  if (youngest == null && oldest == null) return null;
  if (oldest == null) return `${youngest} and over`;
  if (youngest == null) return `Up to ${oldest}`;
  return youngest === oldest ? `${youngest} only` : `${youngest} to ${oldest}`;
}
