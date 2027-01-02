import { createContext, use, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { usePersonId } from '@/auth/session';
import { whenRefused } from '@/server/client';
import {
  getMyProfile,
  getMyRestriction,
  type MyProfile,
  type Restriction,
} from '@/server/operations';
import { useOneAtATime } from '@/use-one-at-a-time';

/**
 * How far into the app someone may go. `unknown` means their profile couldn't be looked up, and
 * `restricted` that they're suspended or banned.
 */
type Access = 'loading' | 'signed-out' | 'restricted' | 'unknown' | 'no-profile' | 'has-profile';

/** How often to check whether a suspension or ban is over, as word of it can be missed. */
const checkAgainAfter = 30_000;

type MyProfileValue = {
  access: Access;
  profile: MyProfile | null;
  /** Looks the profile up again. Call it after creating or changing it. */
  reload: () => Promise<void>;
  /** What keeps them out, while access is `restricted`. */
  restriction: Restriction | null;
  /** Finds out whether they've been suspended, banned or let back in. Never fails. */
  checkAccess: () => Promise<void>;
};

const MyProfileContext = createContext<MyProfileValue>({
  access: 'loading',
  profile: null,
  reload: async () => {},
  restriction: null,
  checkAccess: async () => {},
});

/** The result of a lookup, and whose it was, so one person never sees another's. */
type Lookup = { personId: string; profile: MyProfile | null; failed: boolean };
/** What keeps someone out, or last did if it's over. */
type Kept = { personId: string; restriction: Restriction; isOver: boolean };

export function MyProfileProvider({ children }: { children: ReactNode }) {
  const personId = usePersonId();
  const [lookup, setLookup] = useState<Lookup>();
  const [lastKept, setKept] = useState<Kept>();
  const oneAtATime = useOneAtATime();
  const kept = lastKept?.personId === personId ? lastKept : undefined;
  const isRestricted = kept !== undefined && !kept.isOver;

  async function checkAccess() {
    if (!personId) return;
    try {
      await oneAtATime(async () => {
        const restriction = await getMyRestriction();
        if (restriction) setKept({ personId, restriction, isOver: false });
        else setKept((last) => last && { ...last, isOver: true });
      });
    } catch {
      // Such as without a connection. Whatever they try next checks again.
    }
  }
  const check = useEffectEvent(checkAccess);

  useEffect(() => {
    if (!personId) return;
    const stopNoticing = whenRefused(() => check());
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      stopNoticing();
      returns.remove();
      setKept(undefined);
    };
  }, [personId]);

  useEffect(() => {
    if (!isRestricted) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') check();
    }, checkAgainAfter);
    return () => clearInterval(timer);
  }, [isRestricted]);

  // If they're suspended or banned, this is refused, which checks their access. It runs again once
  // that's over.
  useEffect(() => {
    if (!personId || isRestricted) return;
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
  }, [personId, isRestricted]);

  async function reload() {
    if (!personId) return;
    setLookup({ personId, profile: await getMyProfile(), failed: false });
  }

  const mine = lookup?.personId === personId ? lookup : undefined;
  let access: Access;
  if (personId === null) access = 'signed-out';
  // Stays so when it's over until their profile is looked up, rather than showing Welcome meanwhile.
  else if (isRestricted || (kept && !mine)) access = 'restricted';
  else if (!mine) access = 'loading';
  else if (mine.failed) access = 'unknown';
  else access = mine.profile ? 'has-profile' : 'no-profile';

  return (
    <MyProfileContext
      value={{
        access,
        profile: mine?.profile ?? null,
        reload,
        restriction: kept?.restriction ?? null,
        checkAccess,
      }}>
      {children}
    </MyProfileContext>
  );
}

export const useMyProfile = () => use(MyProfileContext);
