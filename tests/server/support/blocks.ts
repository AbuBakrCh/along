import type { Person } from './people';

/** What blocking someone gives back, whether or not it's refused. */
export const block = (person: Pick<Person, 'rpc'>, { id }: Pick<Person, 'id'>) =>
  person.rpc('block_person', { person_id: id });

export const unblock = (person: Pick<Person, 'rpc'>, { id }: Pick<Person, 'id'>) =>
  person.rpc('unblock_person', { person_id: id });

/** The people someone has blocked, as they see them under Profile. */
export async function blockedBy(person: Person) {
  const { data } = await person.rpc('get_blocked_people').throwOnError();
  return data;
}

/** Someone's profile as another person gets it, or null if they get none. */
export const profileFor = async (viewer: Person, { id }: Pick<Person, 'id'>) =>
  (await viewer.rpc('get_profile', { person_id: id }).maybeSingle().throwOnError()).data;
