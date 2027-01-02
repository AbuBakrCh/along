import { router } from 'expo-router';
import { useMyProfile } from '@/profile/my-profile';

/**
 * Where someone goes after adding the picture they needed. To join a Verified-only Ask,
 * that's `phone` first if they aren't Verified.
 */
export type AfterPicture =
  | { next: 'post-ask' }
  | { next: 'my-asks' }
  | { next: 'join' | 'phone'; askId: string };

/** Goes ahead with something that needs a picture, or to add one first if they have none. */
export function useWithPicture() {
  const { profile } = useMyProfile();
  return (after: AfterPicture, goAhead: () => void) => {
    if (profile?.picture_id) goAhead();
    else router.push({ pathname: '/picture', params: after });
  };
}
