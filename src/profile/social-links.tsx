import { Linking } from 'react-native';
import { Button } from '@/components/button';
import { ErrorText } from '@/components/text';
import type { MyProfile } from '@/server/operations';
import { useAction } from '@/use-action';

/** Someone's Social Links, each null if they have none or this person may not see it. */
type Links = Pick<MyProfile, 'facebook_link' | 'instagram_link'>;

export const hasSocialLinks = (links: Links | null) =>
  Boolean(links?.facebook_link || links?.instagram_link);

/** Opens each of someone's Social Links. Nothing here may suggest that Along has checked them. */
export function SocialLinks({ of: links }: { of: Links }) {
  const { error, run } = useAction();

  const open = (link: string) =>
    run(async () => {
      try {
        await Linking.openURL(link);
      } catch (cause) {
        throw new Error('This link couldn’t be opened.', { cause });
      }
    });

  return (
    <>
      {links.facebook_link && (
        <Button label="Facebook" kind="outline" onPress={() => open(links.facebook_link)} />
      )}
      {links.instagram_link && (
        <Button label="Instagram" kind="outline" onPress={() => open(links.instagram_link)} />
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
}
