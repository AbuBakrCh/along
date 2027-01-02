import { Refusal } from '../_shared/for-person.ts';

// Twilio Verify makes each code, sends it and checks it, so Along never knows one.
// How to set it up: docs/phone-codes.md.

const channels = { WhatsApp: 'whatsapp', SMS: 'sms' } as const;

export async function sendCode(number: string, by: keyof typeof channels) {
  const answer = await askTwilio('Verifications', { To: number, Channel: channels[by] });
  if (answer.ok) return;
  // Wait for the first code to expire: Twilio sends at most 5 in that time.
  if (answer.status === 429) {
    throw new Refusal(429, 'Too many codes have been sent. Wait 10 minutes, then try again.');
  }
  await logFailure('send', answer);
  throw new Refusal(502, 'We couldn’t send a code to that number. Check it, or try again later.');
}

export async function checkCode(number: string, code: string) {
  const answer = await askTwilio('VerificationCheck', { To: number, Code: code });
  // Twilio forgets a code once it expires, is used, or is got wrong too often.
  if (answer.status === 404) throw new Refusal(400, 'That code has expired. Get a new one.');
  if (answer.status === 429) {
    throw new Refusal(429, 'Too many wrong codes. Wait 10 minutes, then get a new one.');
  }
  if (!answer.ok) {
    await logFailure('check', answer);
    throw new Refusal(502, 'We couldn’t check your code. Try again.');
  }
  return (await answer.json()).status === 'approved';
}

async function askTwilio(what: 'Verifications' | 'VerificationCheck', details: Record<string, string>) {
  const [service, key, secret] = [
    'TWILIO_VERIFY_SERVICE_SID',
    'TWILIO_API_KEY',
    'TWILIO_API_SECRET',
  ].map((name) => Deno.env.get(name));
  if (!service || !key || !secret) {
    console.error('Twilio isn’t set up. See docs/phone-codes.md.');
    throw new Refusal(503, 'Confirming a phone number isn’t available yet.');
  }
  try {
    return await fetch(`https://verify.twilio.com/v2/Services/${service}/${what}`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}` },
      body: new URLSearchParams(details),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error('Couldn’t reach Twilio', error);
    throw new Refusal(502, 'Something went wrong. Try again in a minute.');
  }
}

/** Leaves out Twilio's message, as it can contain the phone number. */
async function logFailure(action: string, answer: Response) {
  const { code } = await answer.json().catch(() => ({}));
  console.error(`Twilio couldn’t ${action} a code: status ${answer.status}, error ${code}`);
}
