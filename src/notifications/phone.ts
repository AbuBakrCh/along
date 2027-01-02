import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { keepMyPhone } from '@/server/operations';
import { isForOpenChat } from './read-notification';

/** Along's project on Expo, which docs/notifications.md says how to make. */
const projectId: string | undefined = Constants.expoConfig?.extra?.eas?.projectId;

/**
 * Null where notifications can't arrive: in Expo Go, where even loading the library warns, and until
 * Along has a project on Expo. Then nobody is asked to allow them.
 */
export const library =
  isRunningInExpoGo() || !projectId
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports -- only where it works
      (require('expo-notifications') as typeof import('expo-notifications'));

let openChat: string | undefined;

/** Says which Ask's chat is on the screen, until the function it gives is called. */
export function keepQuietAbout(askId: string) {
  openChat = askId;
  return () => {
    if (openChat === askId) openChat = undefined;
  };
}

// Only asked while the app is open. Otherwise the phone shows everything.
library?.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const shows = !isForOpenChat(request.content.data, openChat);
    return {
      shouldShowBanner: shows,
      shouldShowList: shows,
      shouldPlaySound: shows,
      shouldSetBadge: false,
    };
  },
});

/** Android needs this before it lets anyone allow notifications. The server sends to it by its id. */
async function makeChannel() {
  if (Platform.OS !== 'android') return;
  await library?.setNotificationChannelAsync('default', {
    name: 'Asks and chats',
    importance: library.AndroidImportance.HIGH,
  });
}

/** Shows the phone's own question, if it still asks it. */
export async function askPhone() {
  await makeChannel();
  return library?.requestPermissionsAsync();
}

type PhoneToken = import('expo-notifications').DevicePushToken;

/**
 * Has the server send the signed-in person's notifications to this phone, once they're allowed. Gives
 * whether it worked. It can't without a connection, or on a phone without Google Play services.
 */
export async function keepPhone(changedTo?: PhoneToken) {
  if (!library) return false;
  try {
    await makeChannel();
    const { data } = await library.getExpoPushTokenAsync({ projectId, devicePushToken: changedTo });
    await keepMyPhone(data);
    return true;
  } catch {
    return false;
  }
}
