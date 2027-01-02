import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationPermissionsStatus, NotificationResponse } from 'expo-notifications';
import { router } from 'expo-router';
import { createContext, use, useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { usePersonId } from '@/auth/session';
import { useMyProfile } from '@/profile/my-profile';
import { refreshShowing } from '@/use-on-return';
import { askPhone, keepPhone, library } from './phone';
import { screenFor } from './read-notification';

type NotificationsValue = {
  /** Whether they're off, but the person could turn them on. */
  canTurnOn: boolean;
  /** Asks the phone to allow them, or opens its settings if it won't ask again. */
  turnOn: () => Promise<void>;
  /**
   * Explains them and offers to turn them on, but only ever once on each phone. Call it just after
   * someone does something they'll want to hear back about. Never fails.
   */
  offer: () => Promise<void>;
};

const NotificationsContext = createContext<NotificationsValue>({
  canTurnOn: false,
  turnOn: async () => {},
  offer: async () => {},
});

/** Kept on the phone once they've been offered. */
const offeredKey = 'notifications-offered';

/** Keeps this phone getting the signed-in person's notifications, if they allow it. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const personId = usePersonId();
  const { access } = useMyProfile();
  const [permission, setPermission] = useState<NotificationPermissionsStatus>();
  const isOn = permission?.granted ?? false;
  const keeps = isOn && access === 'has-profile';

  // They may have changed it in the phone's settings meanwhile.
  useEffect(() => {
    if (!library) return;
    const { getPermissionsAsync } = library;
    const look = () => getPermissionsAsync().then(setPermission, () => {});
    look();
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
    });
    return () => returns.remove();
  }, []);

  // Once each time the app starts or someone signs in, and whenever the phone's address changes.
  useEffect(() => {
    if (!library || !keeps) return;
    let kept = false;
    const keep = async (...changedTo: Parameters<typeof keepPhone>) => {
      if (await keepPhone(...changedTo)) kept = true;
    };
    keep();
    const changes = library.addPushTokenListener((token) => {
      kept = false;
      keep(token);
    });
    const returns = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !kept) keep();
    });
    return () => {
      changes.remove();
      returns.remove();
    };
  }, [keeps, personId]);

  async function turnOn() {
    if (!permission?.canAskAgain) return Linking.openSettings();
    setPermission(await askPhone());
  }

  async function offer() {
    if (!permission?.canAskAgain || isOn) return;
    try {
      if (await AsyncStorage.getItem(offeredKey)) return;
      await AsyncStorage.setItem(offeredKey, 'true');
    } catch {
      // Without knowing, it could ask every time. They can still turn them on in the Profile tab.
      return;
    }
    Alert.alert(
      'Turn on notifications?',
      'Along can tell you when someone wants to join your Ask, when you’re accepted, and when there’s a new message or a change of plan.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Turn on', onPress: () => void turnOn().catch(() => {}) },
      ],
    );
  }

  return (
    <NotificationsContext value={{ canTurnOn: permission !== undefined && !isOn, turnOn, offer }}>
      {children}
    </NotificationsContext>
  );
}

export const useNotifications = () => use(NotificationsContext);

/** Opens the right screen when a notification is tapped. Use it beside the screens, once they're there. */
export function OpensNotifications() {
  return library && <OpensTapped useTapped={library.useLastNotificationResponse} />;
}

/** How long to wait to hear that they may still use Along, as on a weak connection. */
const checkFor = 3_000;

type OpensTappedProps = {
  useTapped: typeof import('expo-notifications').useLastNotificationResponse;
};

function OpensTapped({ useTapped }: OpensTappedProps) {
  const tapped = useTapped();
  const personId = usePersonId();
  const { access, checkAccess } = useMyProfile();
  const [checked, setChecked] = useState<NotificationResponse>();

  const check = useEffectEvent(checkAccess);

  useEffect(() => {
    if (!tapped) return;
    // Waits until it's known who they are and that they may use Along, even if they sign in first.
    if (access === 'loading' || access === 'signed-out' || access === 'unknown') return;
    library?.clearLastNotificationResponse();
    if (access !== 'has-profile') return;
    // They may have been suspended since the app was last open.
    const tooLong = new Promise((resolve) => setTimeout(resolve, checkFor));
    Promise.race([check(), tooLong]).then(() => setChecked(tapped));
  }, [tapped, access]);

  const open = useEffectEvent((response: NotificationResponse) => {
    if (access !== 'has-profile' || !personId) return;
    const screen = screenFor(response.notification.request.content.data, personId);
    if (!screen) return;
    // In case it's the one that's showing, which wouldn't otherwise notice.
    refreshShowing();
    // My Asks is always below whatever else is open. Any other screen may be open already.
    if (typeof screen === 'object' && screen.pathname === '/my-asks') router.dismissTo(screen);
    else router.navigate(screen, { dangerouslySingular: true });
  });

  useEffect(() => {
    if (checked) open(checked);
  }, [checked]);

  return null;
}
