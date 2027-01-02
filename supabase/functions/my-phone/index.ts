import { Refusal, run, serveForPerson } from '../_shared/for-person.ts';
import { checkCode, sendCode } from './twilio.ts';

// Sends the signed-in person a code, and confirms their phone number once they enter it. The
// database decides who may have a code and keeps the numbers (supabase/migrations). Twilio makes,
// sends and checks the codes, except on a local server, where the database gives a fixed one.

serveForPerson(async (request, personId) => {
  const details = await request.json().catch(() => ({}));
  if (request.method === 'POST') await send(personId, details);
  else if (request.method === 'PUT') await confirm(personId, details);
  else throw new Refusal(405, 'Something went wrong. Try again.');
});

/** What the database says about a code. `fixed_code` is null unless this is a local server. */
type Code = { phone_number: string; fixed_code: string | null };

async function send(personId: string, details: { number?: unknown; by?: unknown }) {
  const by = details.by === 'SMS' ? 'SMS' : 'WhatsApp';
  // Recorded first, so that nobody gets round the limits by asking many times at once.
  const code: Code = await run('start_phone_code', {
    person_id: personId,
    typed_number: String(details.number ?? ''),
    by_sms: by === 'SMS',
  });
  if (code.fixed_code === null) await sendCode(code.phone_number, by);
}

async function confirm(personId: string, details: { code?: unknown }) {
  const entered = String(details.code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(entered)) throw new Refusal(400, 'Enter all 6 digits.');

  // Counted first, for the same reason.
  const code: Code = await run('try_phone_code', { person_id: personId });
  const isRight =
    code.fixed_code === null
      ? await checkCode(code.phone_number, entered)
      : entered === code.fixed_code;
  if (!isRight) throw new Refusal(400, 'That code isn’t right. Check it and try again.');

  await run('confirm_phone_number', { person_id: personId, phone_number: code.phone_number });
}
