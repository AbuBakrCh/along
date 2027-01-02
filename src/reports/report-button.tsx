import { router } from 'expo-router';
import { Button } from '@/components/button';

/** What someone can report, by its id, and the name of whoever it's about if it's known. */
export type Reported = { what: 'profile' | 'ask' | 'message'; id: string; firstName?: string };

/** Goes to where someone says why they're reporting something. */
export const openReport = (reported: Reported) =>
  router.push({ pathname: '/report', params: reported });

export function ReportButton(reported: Reported) {
  const { what, firstName } = reported;
  const label = what === 'profile' && firstName ? `Report ${firstName}` : `Report this ${nameOf(what)}`;
  return <Button label={label} kind="outline" onPress={() => openReport(reported)} />;
}

export const nameOf = (what: Reported['what']) => (what === 'ask' ? 'Ask' : what);
