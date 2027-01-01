import { router } from 'expo-router';
import { Button } from '@/components/button';
import { useMyProfile } from '@/profile/my-profile';

/** Opens the form for a new Ask, by way of adding a picture if they have none. */
export function PostAskButton() {
  const { profile } = useMyProfile();
  return (
    <Button
      label="Post an Ask"
      kind="sun"
      onPress={() =>
        router.push(
          profile?.picture_id
            ? '/post-ask'
            : { pathname: '/picture', params: { next: 'post-ask' } },
        )
      }
    />
  );
}
