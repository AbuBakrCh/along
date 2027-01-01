import { StyleSheet, Text, type TextProps } from 'react-native';
import { colors, fonts } from '@/theme';

export function Heading({ style, ...props }: TextProps) {
  return <Text role="heading" style={[styles.heading, style]} {...props} />;
}

export function Body({ style, ...props }: TextProps) {
  return <Text style={[styles.body, style]} {...props} />;
}

export function Note({ style, ...props }: TextProps) {
  return <Text style={[styles.note, style]} {...props} />;
}

export function ErrorText({ style, ...props }: TextProps) {
  return <Text role="alert" style={[styles.error, style]} {...props} />;
}

const styles = StyleSheet.create({
  heading: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 33, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.ink },
  note: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: colors.mute },
  error: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 21, color: colors.red },
});
