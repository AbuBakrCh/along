import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describeMoment } from '@/asks/describe-ask';
import type { Outgoing } from '@/chats/outgoing';
import { WithBlueCheck } from '@/components/blue-check';
import { OpensProfile } from '@/components/opens-profile';
import { Body, ErrorText, Note } from '@/components/text';
import { openReport } from '@/reports/report-button';
import type { ChatMessage } from '@/server/operations';
import { colors, fonts } from '@/theme';

/** A message in a chat. Someone else's has their name, which opens their profile, and can be reported. */
export function MessageBubble({ message, isMine }: { message: ChatMessage; isMine: boolean }) {
  return (
    <Bubble
      isMine={isMine}
      text={message.text}
      above={
        !isMine && (
          <OpensProfile personId={message.sender_id} hitSlop={8}>
            <WithBlueCheck isVerified={message.sender_is_verified} size={15}>
              <Text style={styles.sender}>{message.sender_first_name}</Text>
            </WithBlueCheck>
          </OpensProfile>
        )
      }>
      <View style={styles.below}>
        <Note style={styles.small}>{describeMoment(new Date(message.sent_at))}</Note>
        {!isMine && (
          <Pressable
            role="button"
            aria-label="Report this message"
            hitSlop={10}
            onPress={() =>
              openReport({
                what: 'message',
                id: message.message_id,
                firstName: message.sender_first_name,
              })
            }>
            <Note style={[styles.small, styles.report]}>Report</Note>
          </Pressable>
        )}
      </View>
    </Bubble>
  );
}

type OutgoingBubbleProps = { message: Outgoing; onRetry: () => void; onDiscard: () => void };

/** One of the person's own messages on its way, or a way to try again if it failed. */
export function OutgoingBubble({ message, onRetry, onDiscard }: OutgoingBubbleProps) {
  return (
    <Bubble isMine text={message.text}>
      {message.state === 'sending' && <Note style={styles.small}>Sending…</Note>}
      {message.state === 'failed' && (
        <>
          <ErrorText style={styles.failure}>Not sent. {message.error}</ErrorText>
          <View style={styles.choices}>
            <Choice label="Try again" onPress={onRetry} />
            <Choice label="Delete" onPress={onDiscard} />
          </View>
        </>
      )}
    </Bubble>
  );
}

function Choice({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable role="button" hitSlop={10} onPress={onPress}>
      <Text style={styles.choice}>{label}</Text>
    </Pressable>
  );
}

type BubbleProps = { isMine: boolean; text: string; above?: ReactNode; children?: ReactNode };

function Bubble({ isMine, text, above, children }: BubbleProps) {
  return (
    <View style={[styles.message, isMine && styles.mine]}>
      <View style={[styles.bubble, isMine && styles.myBubble]}>
        {above}
        <Body style={isMine && styles.myText}>{text}</Body>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  message: { maxWidth: '78%', alignSelf: 'flex-start', alignItems: 'flex-start', gap: 2 },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubble: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    paddingVertical: 9,
    paddingHorizontal: 13,
  },
  myBubble: { backgroundColor: colors.ink, borderBottomLeftRadius: 16, borderBottomRightRadius: 4 },
  myText: { color: colors.card },
  sender: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  small: { fontSize: 12, lineHeight: 16 },
  below: { flexDirection: 'row', gap: 12 },
  report: { textDecorationLine: 'underline' },
  failure: { textAlign: 'right' },
  choices: { flexDirection: 'row', gap: 20, paddingVertical: 6 },
  choice: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
});
