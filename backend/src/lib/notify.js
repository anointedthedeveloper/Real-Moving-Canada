import { config } from '../config.js';
import { sendEmail } from './email.js';
import { dropInInbox, sendNotification } from './mailbox.js';

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out after a few seconds')), ms))]);
const reason = (err) => String(err?.message || err || 'unknown error').split('\n')[0].slice(0, 200);

/**
 * Tells the team about something new (quote request, contact message, review).
 *  1. The alert is placed straight into the company inbox as an unread message — the same
 *     inbox the admin Mail page shows. Nothing is sent, so there is no spam or delivery risk.
 *  2. If STAFF_NOTIFY_EMAIL names another address, a copy is also emailed there.
 * It never throws: a failed alert must not make the customer's submission fail.
 * Resolves to { sent, error }.
 */
export async function notifyStaff({ subject, text, replyTo }) {
  const errors = [];
  let sent = false;

  if (config.mail.password) {
    try {
      await withTimeout(dropInInbox({ subject, text, replyTo }), 9000);
      sent = true;
    } catch (err) {
      errors.push(`Inbox: ${reason(err)}`);
      console.error('[notify] inbox drop failed:', reason(err));
    }
  } else {
    errors.push('Mailbox password (MAIL_PASSWORD) isn’t set on the server.');
  }

  const copyTo = config.staffEmail && config.staffEmail.toLowerCase() !== config.mail.user.toLowerCase() ? config.staffEmail : '';
  if (copyTo || (!sent && config.resendApiKey)) {
    const to = copyTo || config.mail.user;
    try {
      const viaMailbox = config.mail.password && copyTo;
      if (viaMailbox) await withTimeout(sendNotification({ to, subject, text, replyTo }), 9000);
      else if ((await withTimeout(sendEmail({ to, subject, text, replyTo }), 9000))?.sent !== true) throw new Error('Resend didn’t accept it');
      sent = true;
    } catch (err) {
      errors.push(`Email to ${to}: ${reason(err)}`);
      console.error('[notify] email failed:', reason(err));
    }
  }
  return { sent, error: sent ? '' : errors.join(' ') };
}
