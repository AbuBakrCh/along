import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState } from 'react-native';
import type { Database } from './database.types';

/**
 * In development the local server runs on the same computer as Expo, so the
 * address that loaded the app also reaches the server, even from a real phone.
 */
function findServerUrl() {
  if (process.env.EXPO_PUBLIC_SUPABASE_URL) return process.env.EXPO_PUBLIC_SUPABASE_URL;
  const expoHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__ && expoHost) return `http://${expoHost}:54321`;
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL to the address of the Along server.');
}

function findPublishableKey() {
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error('Set EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');
  return key;
}

export const serverUrl = findServerUrl();
export const publishableKey = findPublishableKey();

export const server = createClient<Database>(serverUrl, publishableKey, {
  auth: { storage: AsyncStorage, detectSessionInUrl: false },
});

// Phones pause timers in the background, so only renew sign-ins while open.
AppState.addEventListener('change', (state) => {
  if (state === 'active') server.auth.startAutoRefresh();
  else server.auth.stopAutoRefresh();
});
