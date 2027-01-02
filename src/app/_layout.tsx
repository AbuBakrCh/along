import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SessionProvider } from '@/auth/session';
import { ChatChangesProvider } from '@/chats/chat-changes';
import { OutgoingProvider } from '@/chats/outgoing';
import { NotificationsProvider, OpensNotifications } from '@/notifications/notifications';
import { MyProfileProvider, useMyProfile } from '@/profile/my-profile';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SessionProvider>
      <MyProfileProvider>
        <ChatChangesProvider>
          <OutgoingProvider>
            <NotificationsProvider>
              <StatusBar style="dark" />
              <Screens />
            </NotificationsProvider>
          </OutgoingProvider>
        </ChatChangesProvider>
      </MyProfileProvider>
    </SessionProvider>
  );
}

function Screens() {
  const { access } = useMyProfile();
  const [started, setStarted] = useState(false);
  const [fontsLoaded, fontsError] = useFonts({
    BricolageGrotesque_700Bold,
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });
  const ready = access !== 'loading' && (fontsLoaded || fontsError !== null);
  if (ready && !started) setStarted(true);

  useEffect(() => {
    if (started) SplashScreen.hide();
  }, [started]);

  if (!started) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={access === 'has-profile'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="edit-profile" />
          <Stack.Screen name="blocked-people" />
          <Stack.Screen name="picture" />
          <Stack.Screen name="phone" />
          <Stack.Screen name="post-ask" />
          <Stack.Screen name="edit-ask/[id]" />
          <Stack.Screen name="ask/[id]" />
          <Stack.Screen name="join/[id]" />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="person/[id]" />
          <Stack.Screen name="full-picture/[id]" />
          <Stack.Screen name="report" />
        </Stack.Protected>
        <Stack.Protected guard={access === 'no-profile'}>
          <Stack.Screen name="create-profile" />
        </Stack.Protected>
        <Stack.Protected guard={access === 'restricted'}>
          <Stack.Screen name="no-access" />
        </Stack.Protected>
        <Stack.Protected guard={access === 'unknown'}>
          <Stack.Screen name="could-not-load" />
        </Stack.Protected>
        {/* Stays up just after signing in, until the person's profile is looked up. */}
        <Stack.Protected guard={access === 'signed-out' || access === 'loading'}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
      </Stack>
      <OpensNotifications />
    </>
  );
}
