import { config } from '../config.js';
import { sendEmail } from './email.js';
import { sendNotification } from './mailbox.js';

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out after a few seconds')), ms))]);
const reason = (err) => String(err?.message || err || 'unknown error').split('\n')[0].slice(0, 200);

/**
 * Tells the team about something new (quote request, contact message, review) by email.
 * It goes through the company mailbox when MAIL_PASSWORD is set — so it lands in the same inbox
 * the admin Mail page shows — and falls back to Resend. It never throws: a failed
 * notification must not make the customer's submission fail. Resolves to { sent, error }.
 */
export async function notifyStaff({ subject, text, replyTo }) {
  const to = config.staffEmail || config.mail.user;
  let error = '';
  if (config.mail.password) {
    try {
      await withTimeout(sendNotification({ to, subject, text, replyTo }), 9000);
      return { sent: true, error: '' };
    } catch (err) {
      error = `Mailbox: ${reason(err)}`;
      console.error('[notify] mailbox send failed:', reason(err));
    }
  } else {
    error = 'Mailbox password (MAIL_PASSWORD) isn’t set on the server.';
  }
  if (!config.resendApiKey) return { sent: false, error };
  try {
    const result = await withTimeout(sendEmail({ to, subject, text, replyTo }), 9000);
    return result?.sent ? { sent: true, error: '' } : { sent: false, error: `${error} Resend didn’t accept it.` };
  } catch (err) {
    console.error('[notify] email failed:', reason(err));
    return { sent: false, error: `${error} Resend: ${reason(err)}` };
  }
}
