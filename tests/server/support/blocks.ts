import { test } from 'vitest';
import type { Person } from './people';

/** What blocking someone gives back, whether or not it's refused. */
export const block = (person: Pick<Person, 'rpc'>, { id }: Pick<Person, 'id'>) =>
  person.rpc('block_person', { person_id: id });

export const unblock = (person: Pick<Person, 'rpc'>, { id }: Pick<Person, 'id'>) =>
  person.rpc('unblock_person', { person_id: id });

/** Tests a rule both ways round: with the Asker as the one who blocks, and with the other person. */
export const eitherWay = test.for(['the Asker', 'the other person'] as const);

/** Blocks one of an Asker and another person for the other, and gives a way to undo it. */
export async function blockBetween(blocker: string, asker: Person, other: Person) {
  const [by, whom] = blocker === 'the Asker' ? [asker, other] : [other, asker];
  await block(by, whom).throwOnError();
  return () => unblock(by, whom).throwOnError();
}

/** The people someone has blocked, as they see them under Profile. */
export async function blockedBy(person: Person) {
  const { data } = await person.rpc('get_blocked_people').throwOnError();
  return data;
}

/** Someone's profile as another person gets it, or null if they get none. */
export const profileFor = async (viewer: Person, { id }: Pick<Person, 'id'>) =>
  (await viewer.rpc('get_profile', { person_id: id }).maybeSingle().throwOnError()).data;
