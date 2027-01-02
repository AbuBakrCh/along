import type { MyProfile } from '@/server/operations';

/** Whether the person has the blue check, going by their own profile. */
export const isVerified = (profile: Pick<MyProfile, 'phone_number'> | null) =>
  Boolean(profile?.phone_number);
