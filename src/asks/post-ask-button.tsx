import { router } from 'expo-router';
import { Button } from '@/components/button';
import { useWithPicture } from '@/profile/use-with-picture';

/** Opens the form for a new Ask, by way of adding a picture if they have none. */
export function PostAskButton() {
  const withPicture = useWithPicture();
  return (
    <Button
      label="Post an Ask"
      kind="sun"
      onPress={() => withPicture({ next: 'post-ask' }, () => router.push('/post-ask'))}
    />
  );
}
