import type { ExpoConfig } from 'expo/config';

// Android refuses plain http in installable builds. Only a build aimed at a
// local server (the app test) needs it; a real server is always https.
const usesLocalServer = process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('http://') ?? false;

const config: ExpoConfig = {
  name: 'Along',
  slug: 'along',
  version: '0.1.0',
  orientation: 'portrait',
  scheme: 'along',
  platforms: ['android', 'ios'],
  android: { package: 'com.abubakrch.along' },
  ios: { bundleIdentifier: 'com.abubakrch.along' },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-notifications',
    ['expo-splash-screen', { backgroundColor: '#ffc21a' }],
    [
      'expo-image-picker',
      {
        cameraPermission: 'Along uses the camera to take your profile picture.',
        photosPermission: 'Along uses your photos so you can choose a profile picture.',
        microphonePermission: false,
      },
    ],
    ['expo-build-properties', { android: { usesCleartextTraffic: usesLocalServer } }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
