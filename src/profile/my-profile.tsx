import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { usePersonId } from '@/auth/session';
import { getMyProfile, type MyProfile } from '@/server/operations';

/** How far into the app someone may go. `unknown` means their profile couldn't be looked up. */
type Access = 'loading' | 'signed-out' | 'unknown' | 'no-profile' | 'has-profile';

type MyProfileValue = {
  access: Access;
  profile: MyProfile | null;
  /** Looks the profile up again. Call it after creating or changing it. */
  reload: () => Promise<void>;
};

const MyProfileContext = createContext<MyProfileValue>({
  access: 'loading',
  profile: null,
  reload: async () => {},
});

/** The result of a lookup, and whose it was, so one person never sees another's. */
type Lookup = { personId: string; profile: MyProfile | null; failed: boolean };

export function MyProfileProvider({ children }: { children: ReactNode }) {
  const personId = usePersonId();
  const [lookup, setLookup] = useState<Lookup>();

  useEffect(() => {
    if (!personId) return;
    let current = true;
    const finish = (profile: MyProfile | null, failed: boolean) => {
      if (current) setLookup({ personId, profile, failed });
    };
    getMyProfile().then(
      (profile) => finish(profile, false),
      () => finish(null, true),
    );
    return () => {
      current = false;
      setLookup(undefined);
    };
  }, [personId]);

  async function reload() {
    if (!personId) return;
    setLookup({ personId, profile: await getMyProfile(), failed: false });
  }

  const mine = lookup?.personId === personId ? lookup : undefined;
  let access: Access;
  if (personId === null) access = 'signed-out';
  else if (!mine) access = 'loading';
  else if (mine.failed) access = 'unknown';
  else access = mine.profile ? 'has-profile' : 'no-profile';

  return (
    <MyProfileContext value={{ access, profile: mine?.profile ?? null, reload }}>
      {children}
    </MyProfileContext>
  );
}

export const useMyProfile = () => use(MyProfileContext);
