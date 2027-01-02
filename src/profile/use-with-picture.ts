import { router, type Href } from 'expo-router';
import { useMyProfile } from '@/profile/my-profile';

/**
 * Where someone goes after adding the picture they needed. To join a Verified-only Ask,
 * that's `phone` first if they aren't Verified.
 */
export type AfterPicture =
  | { next: 'post-ask' }
  | { next: 'my-asks' }
  | { next: 'join' | 'phone'; askId: string };

type FormAfterPicture = Exclude<AfterPicture, { next: 'my-asks' }>;

/** The screen they go on to. Nothing under My Asks has one of its own. */
export function formAfterPicture(after: FormAfterPicture): Href {
  switch (after.next) {
    case 'post-ask':
      return '/post-ask';
    case 'join':
      return { pathname: '/join/[id]', params: { id: after.askId } };
    case 'phone':
      return { pathname: '/phone', params: { askId: after.askId } };
  }
}

/** Goes ahead with something that needs a picture, or to add one first if they have none. */
export function useWithPicture() {
  const { profile } = useMyProfile();
  return (after: AfterPicture, goAhead: () => void) => {
    if (profile?.picture_id) goAhead();
    else router.push({ pathname: '/picture', params: after });
  };
}
