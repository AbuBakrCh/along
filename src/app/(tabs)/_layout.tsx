import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts } from '@/theme';

const shapes = {
  feed: 'M4 5h16v6H4zM4 14h16v5H4z',
  myAsks: 'M12 2 21 11 12 20 3 11z',
  chats: 'M4 4h16v12H10l-5 4v-4H4z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-5 4-7 8-7s8 2 8 7z',
};

function icon(shape: keyof typeof shapes) {
  return function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24">
        <Path
          d={shapes[shape]}
          fill={focused ? colors.sun : 'none'}
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    );
  };
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.mute,
        tabBarLabelStyle: { fontFamily: fonts.bodySemiBold, fontSize: 13 },
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Feed', tabBarIcon: icon('feed') }} />
      <Tabs.Screen name="my-asks" options={{ title: 'My Asks', tabBarIcon: icon('myAsks') }} />
      <Tabs.Screen name="chats" options={{ title: 'Chats', tabBarIcon: icon('chats') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
