import { router } from 'expo-router';
import { Pressable, type PressableProps } from 'react-native';

/** Whatever it holds opens someone's profile when tapped. */
export function OpensProfile({ personId, ...props }: PressableProps & { personId: string }) {
  return (
    <Pressable
      role="button"
      accessibilityHint="Opens their profile"
      onPress={() => router.push({ pathname: '/person/[id]', params: { id: personId } })}
      {...props}
    />
  );
}
