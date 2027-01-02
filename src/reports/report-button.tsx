import { router } from 'expo-router';
import { Button } from '@/components/button';

/** What someone can report, by its id, and the name of whoever it's about if it's known. */
export type Reported = { what: 'profile' | 'ask' | 'message'; id: string; firstName?: string };

/** Goes to where someone says why they're reporting something. */
export const openReport = (reported: Reported) =>
  router.push({ pathname: '/report', params: reported });

/** What someone is about to do, such as "Report Bilal" or "Report this Ask". */
export function describeReport({ what, firstName }: Reported) {
  if (what === 'profile' && firstName) return `Report ${firstName}`;
  return `Report this ${what === 'ask' ? 'Ask' : what}`;
}

export function ReportButton(reported: Reported) {
  return (
    <Button label={describeReport(reported)} kind="outline" onPress={() => openReport(reported)} />
  );
}
