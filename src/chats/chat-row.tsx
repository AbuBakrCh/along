import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePersonId } from '@/auth/session';
import { describeLatest } from '@/chats/describe-chat';
import { useOutgoing } from '@/chats/outgoing';
import { Kite } from '@/components/kite';
import { ErrorText, Note } from '@/components/text';
import type { ChatSummary } from '@/server/operations';
import { colors, fonts } from '@/theme';

/** A chat in the Chats tab, marked if it's unread. Opens it. */
export function ChatRow({ chat }: { chat: ChatSummary }) {
  const personId = usePersonId();
  const [outgoing] = useOutgoing(chat.ask_id);
  const hasFailed = outgoing.some((message) => message.state === 'failed');
  return (
    <Pressable
      role="button"
      onPress={() => router.push({ pathname: '/chat/[id]', params: { id: chat.ask_id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Kite category={chat.category} size={38} />
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={1}>
          {chat.title}
        </Text>
        {hasFailed ? (
          <ErrorText>Your message wasn’t sent</ErrorText>
        ) : (
          <Note numberOfLines={1} style={chat.is_unread && styles.unreadText}>
            {describeLatest(chat, personId)}
          </Note>
        )}
      </View>
      {chat.is_unread && <View role="img" aria-label="Unread" style={styles.unread} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 14,
  },
  pressed: { opacity: 0.8 },
  words: { flex: 1 },
  title: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  unreadText: { fontFamily: fonts.bodySemiBold, color: colors.ink },
  unread: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.red },
});
