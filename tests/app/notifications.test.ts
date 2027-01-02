import { expect, test } from 'vitest';
import { isForOpenChat, screenFor } from '../../src/notifications/read-notification';

/** What the server sends with a notification to Ayesha. */
const sent = (kind: string) => ({ person_id: 'ayesha', kind, ask_id: 'tennis' });

test.each([
  ['Join Request', { pathname: '/my-asks', params: { part: 'Posted' } }],
  ['Accepted', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Ask changed', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Ask cancelled', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Ask removed', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Ask restored', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Blocked Buddy', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  ['Ask starting', { pathname: '/ask/[id]', params: { id: 'tennis' } }],
  // Where it can be renewed.
  ['Ask expiring', { pathname: '/my-asks', params: { part: 'Posted' } }],
  ['Message', { pathname: '/chat/[id]', params: { id: 'tennis' } }],
  // They may not be able to open the Ask any more, but it stays in their list.
  ['Declined', { pathname: '/my-asks', params: { part: 'Joined' } }],
  ['Removed', { pathname: '/my-asks', params: { part: 'Joined' } }],
])('tapping "%s" opens the right screen', (kind, screen) => {
  expect(screenFor(sent(kind), 'ayesha')).toEqual(screen);
});

test('tapping someone else’s notification opens nothing', () => {
  expect(screenFor(sent('Message'), 'bilal')).toBeNull();
});

test('a notification this version of the app doesn’t know opens nothing', () => {
  expect(screenFor(sent('Something new'), 'ayesha')).toBeNull();
  expect(screenFor({ person_id: 'ayesha', kind: 'Message' }, 'ayesha')).toBeNull();
  expect(screenFor(undefined, 'ayesha')).toBeNull();
});

test('only messages in the chat that’s open are kept quiet', () => {
  expect(isForOpenChat(sent('Message'), 'tennis')).toBe(true);
  expect(isForOpenChat(sent('Message'), 'chess')).toBe(false);
  expect(isForOpenChat(sent('Message'), undefined)).toBe(false);
  expect(isForOpenChat(sent('Ask changed'), 'tennis')).toBe(false);
});
