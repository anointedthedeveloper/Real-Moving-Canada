import { config } from '../config.js';
import { sendEmail } from './email.js';
import { sendNotification } from './mailbox.js';

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);

/**
 * Tells the team about something new (quote request, contact message, review) by email.
 * It goes through the company mailbox when MAIL_PASSWORD is set — so it lands in the same inbox
 * the admin Mail page shows — and falls back to Resend. It never throws: a failed
 * notification must not make the customer's submission fail.
 */
export async function notifyStaff({ subject, text, replyTo }) {
  const to = config.staffEmail || config.mail.user;
  if (config.mail.password) {
    try {
      await withTimeout(sendNotification({ to, subject, text, replyTo }), 9000);
      return true;
    } catch (err) {
      console.error('[notify] mailbox send failed:', err?.message || err);
    }
  }
  try {
    const result = await withTimeout(sendEmail({ to, subject, text, replyTo }), 9000);
    return Boolean(result?.sent);
  } catch (err) {
    console.error('[notify] email failed:', err?.message || err);
    return false;
  }
}
