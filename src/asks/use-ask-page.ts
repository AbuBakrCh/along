import { getAsk, getMeetingPoint } from '@/server/operations';
import { useLoaded } from '@/use-loaded';

/** An Ask and its meeting point, each null if the person may not have it. */
export const useAskPage = (askId: string) =>
  useLoaded(async () => {
    const [ask, meetingPoint] = await Promise.all([getAsk(askId), getMeetingPoint(askId)]);
    return { ask, meetingPoint };
  });
