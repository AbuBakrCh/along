import { askToJoin } from './join-requests';
import type { Person } from './people';
import { personWithPicture } from './pictures';

type Links = { facebook_link?: string; instagram_link?: string };

/** Saves someone's Social Links, and gives the refusal if there is one. */
export async function saveLinks(person: Person, links: Links) {
  const { error } = await person.rpc('update_my_profile', {
    first_name: 'Ayesha',
    neighbourhood: 'Gulberg',
    interests: ['Study'],
    bio: '',
    ...links,
  });
  return error?.message ?? null;
}

/** Someone's own Social Links, as they see them under Profile. */
export async function myLinks(person: Person) {
  const { data } = await person.rpc('get_my_profile').single().throwOnError();
  return { facebook: data.facebook_link, instagram: data.instagram_link };
}

export const noLinks = { facebook: null, instagram: null };

/** A new person who has both Social Links and a picture, so they can post Asks and join them. */
export async function personWithLinks(details?: Parameters<typeof personWithPicture>[0]) {
  const person = await personWithPicture(details);
  const refusal = await saveLinks(person, {
    facebook_link: 'facebook.com/ayesha',
    instagram_link: 'instagram.com/ayesha',
  });
  if (refusal) throw new Error(refusal);
  return person;
}

/** Someone's Social Links, as another person sees them on their profile. */
export async function linksOf(person: Person, viewer: Person) {
  const { data } = await viewer
    .rpc('get_profile', { person_id: person.id })
    .single()
    .throwOnError();
  return { facebook: data.facebook_link, instagram: data.instagram_link };
}

/** What `linksOf` gives for a `personWithLinks` who shared them. */
export const bothLinks = {
  facebook: 'https://www.facebook.com/ayesha',
  instagram: 'https://www.instagram.com/ayesha',
};

/** Sends a Join Request that shares the person's Social Links with the Asker, and gives its id. */
export const askToJoinSharingLinks = (person: Person, askId: string) =>
  askToJoin(person, askId, undefined, true);

/** Stops an Ask's Buddies seeing its Asker's Social Links. */
export const stopSharingWithBuddies = (asker: Pick<Person, 'rpc'>, askId: string) =>
  asker.rpc('stop_sharing_links_with_buddies', { ask_id: askId });

/** Stops an Asker seeing the Social Links that someone shared with them in a Join Request. */
export const stopSharingWithAsker = (person: Pick<Person, 'rpc'>, joinRequestId: string) =>
  person.rpc('stop_sharing_links_with_asker', { join_request_id: joinRequestId });
