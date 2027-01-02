# Phone codes

People get the blue check by entering a code sent to their phone: by WhatsApp, or by SMS as a backup. On a hosted server, [Twilio Verify](https://www.twilio.com/docs/verify) makes, sends and checks the codes. Until it's set up, asking for a code says that it isn't available yet, and nothing is sent.

Checked against Twilio's and Supabase's documentation on 2 January 2027. No real code has been sent yet.

## Setting it up

The founder does these. Meta's business check can take 1–2 weeks, so start early.

1. Create a [Twilio account](https://www.twilio.com/try-twilio) and upgrade it from the trial. Add a little credit and leave **auto-recharge off**, so that the credit is the most that can be lost.
2. [Register a WhatsApp sender](https://www.twilio.com/docs/whatsapp/self-sign-up). It needs a phone number that isn't used on WhatsApp already, and a WhatsApp Business Account, which Twilio's sign-up makes with your Facebook login. People see its name on each code, so call it Along.
3. Create a [Messaging Service](https://www.twilio.com/docs/messaging/services) and add the WhatsApp sender to it.
4. Under **Identity > Verify > Services**, create a service called Along with **6-digit codes**. Under **Verification channels**, turn on SMS and WhatsApp, and choose that Messaging Service for WhatsApp. Turn off the other channels. [Twilio's steps](https://www.twilio.com/docs/verify/whatsapp/byo)
5. In Verify's settings, [allow only Pakistan](https://www.twilio.com/docs/verify/preventing-toll-fraud) under **Geo permissions**, and keep **Fraud Guard** on. The newer console has both in the service itself, under **Fraud & Geo Permissions**.
6. Create a standard [API key](https://www.twilio.com/docs/iam/api-keys) for Along. Its secret is shown only once.
7. In the live Supabase project, open **Edge Functions > Secrets** and add these. Never put them in this repository.

   | Secret | Value |
   |---|---|
   | `TWILIO_VERIFY_SERVICE_SID` | The Verify service's id, starting `VA` |
   | `TWILIO_API_KEY` | The API key's id, starting `SK` |
   | `TWILIO_API_SECRET` | The API key's secret |

8. Send the migrations and functions to the live project, as the [README](../README.md#stand-ins-for-the-outside-world) says.
9. In the live Supabase project, leave **Phone** off under **Authentication > Sign In / Providers**. Along doesn't use it, and it would let anyone have codes sent without the limits below.

## Checking it before inviting anyone

1. In the live project's SQL editor, run `select outside.fixed_phone_code(), to_regnamespace('stand_ins');`. Both must be null. Anything else means `supabase/seed.sql` was run there and fixed codes work: start again with a new project.
2. Get the blue check on your own phone. The code must arrive **on WhatsApp, from Along**. If WhatsApp is set up wrongly, Twilio sends an expensive SMS instead, without an error.
3. On a second phone number, wait a minute, choose **Send by SMS instead**, and check that it arrives.
4. Find both under **Verify > Logs** in Twilio, and what each one cost under **Billing > Usage**. Compare with the prices below before inviting testers.

## What it costs

Prices for Pakistani numbers, in US dollars, before tax:

| | WhatsApp | SMS |
|---|---|---|
| [Twilio Verify](https://www.twilio.com/en-us/verify/pricing), for each number confirmed | 0.05 | 0.05 |
| Sending | 0.005 to [Twilio](https://www.twilio.com/en-us/whatsapp/pricing), and about 0.015 to Meta | [0.4734](https://www.twilio.com/en-us/sms/pricing/pk) |
| **Total, if the first code works** | **about 0.07** | **about 0.52** |

**Confirm Meta's part.** It comes from [a news report](https://propakistani.pk/2026/09/15/meta-charges-pakistan-11x-more-than-india-for-whatsapp-business-messages/) of the prices from October 2026. Look up "authentication" for Pakistan in [Meta's rate card](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing). Meta's higher international price applies only to businesses sending over 750,000 messages in 30 days.

## Limits

The server keeps these, whatever the app asks for. They're in `supabase/migrations/20270112000000_phone.sql`.

- Codes go only to Pakistani mobile numbers, and only to people with a profile.
- Someone waits a minute between codes, and gets 5 in 24 hours. Each number also gets 5 in 24 hours, whoever asks. Codes that Twilio refused to send don't count.
- SMS is only for a number that was sent a code on WhatsApp in the last 24 hours, and someone gets 2 in that time. This can't count the codes that Twilio itself switches from WhatsApp to SMS, which it does when WhatsApp is down or set up wrongly. You can ask Twilio to turn that off.
- A code works for 10 minutes and can be tried 5 times. Sending it again changes neither, as Twilio sends the same code.

## Why not Supabase's own phone confirmation

Supabase Auth can send codes through Twilio too, but turning that on also turns on signing in by phone. Anyone could then have codes sent to any number, and someone given a recycled number could sign in to its last owner's account.
