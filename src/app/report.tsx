import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Chips, Field, TextField } from '@/components/fields';
import { FormScreen } from '@/components/form-screen';
import { Body, ErrorText, Note } from '@/components/text';
import { describeReport, type Reported } from '@/reports/report-button';
import { reportAsk, reportMessage, reportProfile, type ReportReason } from '@/server/operations';
import { useAction } from '@/use-action';

// In the order they're shown. Typechecking fails if one is missing.
const reasons = {
  'Romantic advances': true,
  'Harassment or threats': true,
  'Fake picture': true,
  'False age or gender': true,
  'No-show': true,
  'Offensive content': true,
  'Spam or scam': true,
  'Something else': true,
} as const satisfies Record<ReportReason, true>;

const send = { profile: reportProfile, ask: reportAsk, message: reportMessage };

/**
 * Where someone reports a profile, an Ask or a chat message. It works even if they can no longer see
 * it, and never says so, as that could tell them that they've been blocked.
 */
export default function Report() {
  const reported = useLocalSearchParams<Reported>();
  const { what, id, firstName } = reported;
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [isSent, setIsSent] = useState(false);
  const { busy, error, run } = useAction();

  if (isSent) {
    return (
      <FormScreen title="Report sent">
        <Body>Thank you. We’ll review it within 24 hours.</Body>
        <Button label="Back" onPress={() => router.back()} />
      </FormScreen>
    );
  }

  async function submit() {
    if (!reason) throw new Error('Choose a reason.');
    await send[what](id, reason, details);
    setIsSent(true);
  }

  return (
    <FormScreen title={describeReport(reported)}>
      <Note>Only Along’s team sees this. {firstName ?? 'The other person'} isn’t told.</Note>
      <Field label="What’s wrong?">
        <Chips
          single
          label="What’s wrong?"
          options={Object.keys(reasons) as ReportReason[]}
          chosen={reason ? [reason] : []}
          onPress={setReason}
        />
      </Field>
      <TextField
        label="Details (optional)"
        testID="report-details"
        value={details}
        onChangeText={setDetails}
        maxLength={1000}
        multiline
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button label="Send report" disabled={busy} onPress={() => run(submit)} />
      <Button label="Cancel" kind="outline" disabled={busy} onPress={() => router.back()} />
    </FormScreen>
  );
}
