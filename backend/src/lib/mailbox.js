import { config } from '../config.js';
import { unavailable, notFound, badRequest } from './errors.js';

/**
 * The mail libraries are loaded on first use, so the rest of the API (sign-in, quotes…)
 * keeps working even on a host whose Node version can't run one of them.
 */
const lib = async (name, load) => {
  try {
    const m = await load(); // literal import() calls below, so the host bundles each package
    return m.default && !m.ImapFlow && !m.simpleParser ? m.default : m;
  } catch (err) {
    // Only admins and staff ever see this, so the real cause is included to make it fixable.
    throw unavailable(`The mail service can’t start on this server (${name}: ${String(err?.message || err).split('\n')[0].slice(0, 160)}; Node ${process.version}).`);
  }
};

/**
 * The staff mailbox behind the admin inbox. A short-lived IMAP connection is opened
 * per request (works on serverless hosts) and always closed afterwards.
 */
const assertConfigured = () => {
  if (!config.mail.password) throw unavailable('The staff mailbox isn’t connected yet. Add MAIL_PASSWORD to the API settings.');
};

async function withImap(fn) {
  assertConfigured();
  const { ImapFlow } = await lib('imapflow', () => import('imapflow'));
  const client = new ImapFlow({
    host: config.mail.imapHost,
    port: config.mail.imapPort,
    secure: true,
    auth: { user: config.mail.user, pass: config.mail.password },
    logger: false,
    socketTimeout: 20000,
  });
  client.on('error', () => {}); // surfaced through the awaited calls below
  try {
    await client.connect();
  } catch (err) {
    throw unavailable(err?.authenticationFailed ? 'The mailbox rejected the saved login. Check MAIL_USER and MAIL_PASSWORD.' : 'We couldn’t reach the mail server. Please try again.');
  }
  try {
    return await fn(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

const addr = (list) => (list?.value || []).map((a) => ({ name: a.name || '', address: a.address || '' }));

/**
 * Mail HTML is untrusted but must keep its own layout, so tags, tables and CSS are kept and
 * everything that can run code or navigate is removed. The page shows it in a sandboxed frame
 * whose Content-Security-Policy blocks every remote load (images, fonts, CSS url()) until the
 * admin chooses "Show images".
 */
const TAGS = ['a', 'abbr', 'address', 'article', 'aside', 'b', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins', 'li', 'main', 'mark', 'nav', 'ol', 'p', 'pre', 's', 'section', 'small', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'tt', 'u', 'ul'];
const ATTRS = ['style', 'class', 'id', 'align', 'valign', 'bgcolor', 'background', 'width', 'height', 'border', 'cellpadding', 'cellspacing', 'colspan', 'rowspan', 'dir', 'lang', 'title', 'color', 'face', 'size', 'nowrap', 'role'];

export async function cleanHtml(html) {
  const sanitizeHtml = await lib('sanitize-html', () => import('sanitize-html'));
  return sanitizeHtml(html, {
    allowedTags: TAGS,
    allowVulnerableTags: true, // <style> is needed for email layouts; the frame's CSP blocks any remote loading
    allowedAttributes: { '*': ATTRS, a: ['href', 'name', 'target', 'rel'], img: ['src', 'alt', 'width', 'height', 'style', 'class', 'border', 'align'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['http', 'https', 'data'] },
    transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }) },
  });
}

/** Does the (cleaned) message pull in anything from the internet when displayed? */
const hasRemote = (html) => /<img[^>]+src=["']?https?:|url\(\s*["']?https?:|background=["']?https?:|@import/i.test(html);

/** Inline pictures (cid:) become data: URIs so they show without any remote request. */
function inlineCidImages(html, attachments) {
  let budget = 3 * 1024 * 1024;
  const used = new Set();
  let out = html;
  for (const [i, a] of (attachments || []).entries()) {
    if (!a.cid || !/^image\//i.test(a.contentType || '') || !a.content || a.content.length > 1024 * 1024 || a.content.length > budget) continue;
    const re = new RegExp(`cid:${a.cid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi');
    if (!re.test(out)) continue;
    budget -= a.content.length;
    out = out.replace(re, `data:${a.contentType};base64,${a.content.toString('base64')}`);
    used.add(i);
  }
  return { html: out, used };
}

const FOLDER_LABELS = { inbox: 'Inbox', sent: 'Sent', drafts: 'Drafts', junk: 'Spam', trash: 'Trash', archive: 'Archive' };

export async function listFolders() {
  return withImap(async (c) => {
    const boxes = await c.list({ statusQuery: { unseen: true } });
    return boxes
      .filter((b) => !b.flags.has('\\Noselect'))
      .map((b) => {
        const kind = b.path.toUpperCase() === 'INBOX' ? 'inbox' : (b.specialUse || '').replace('\\', '').toLowerCase();
        return { path: b.path, name: FOLDER_LABELS[kind] || b.name, kind: kind || 'other', unseen: b.status?.unseen || 0 };
      })
      .sort((a, b) => Object.keys(FOLDER_LABELS).indexOf(a.kind) - Object.keys(FOLDER_LABELS).indexOf(b.kind) || a.name.localeCompare(b.name));
  });
}

const summary = (m) => ({
  uid: m.uid,
  subject: m.envelope?.subject || '(no subject)',
  from: m.envelope?.from?.[0] ? { name: m.envelope.from[0].name || '', address: m.envelope.from[0].address || '' } : { name: '', address: '' },
  to: (m.envelope?.to || []).map((a) => ({ name: a.name || '', address: a.address || '' })),
  date: (m.envelope?.date || m.internalDate)?.toISOString?.() || null,
  seen: m.flags?.has('\\Seen') ?? true,
  flagged: m.flags?.has('\\Flagged') ?? false,
});

export async function listMessages({ folder, page = 1, perPage = 25, query = '' }) {
  return withImap(async (c) => {
    const lock = await c.getMailboxLock(folder).catch(() => { throw notFound('That folder doesn’t exist.'); });
    try {
      let uids;
      if (query) {
        uids = (await c.search({ or: [{ subject: query }, { from: query }, { to: query }, { body: query }] }, { uid: true })) || [];
        uids.sort((a, b) => b - a);
      }
      const total = query ? uids.length : c.mailbox.exists;
      const start = (page - 1) * perPage;
      const items = [];
      const fields = { uid: true, envelope: true, flags: true, internalDate: true };
      if (query) {
        const slice = uids.slice(start, start + perPage);
        if (slice.length) for await (const m of c.fetch(slice, fields, { uid: true })) items.push(summary(m));
      } else if (total > start) {
        const hi = total - start;
        const lo = Math.max(1, hi - perPage + 1);
        for await (const m of c.fetch(`${lo}:${hi}`, fields)) items.push(summary(m));
      }
      items.sort((a, b) => new Date(b.date) - new Date(a.date));
      return { items, total, page, perPage };
    } finally {
      lock.release();
    }
  });
}

export async function readMessage({ folder, uid, markSeen = true }) {
  return withImap(async (c) => {
    const lock = await c.getMailboxLock(folder).catch(() => { throw notFound('That folder doesn’t exist.'); });
    try {
      const msg = await c.fetchOne(uid, { source: true, flags: true, envelope: true }, { uid: true });
      if (!msg?.source) throw notFound('That message no longer exists.');
      const { simpleParser } = await lib('mailparser', () => import('mailparser'));
      const mail = await simpleParser(msg.source);
      const inline = mail.html ? inlineCidImages(mail.html, mail.attachments) : { html: '', used: new Set() };
      const cleaned = inline.html ? await cleanHtml(inline.html) : '';
      if (markSeen && !msg.flags.has('\\Seen')) await c.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
      return {
        uid,
        subject: mail.subject || '(no subject)',
        from: addr(mail.from)[0] || { name: '', address: '' },
        to: addr(mail.to),
        cc: addr(mail.cc),
        replyTo: addr(mail.replyTo)[0] || null,
        date: mail.date?.toISOString() || null,
        messageId: mail.messageId || null,
        references: [].concat(mail.references || []),
        seen: true,
        flagged: msg.flags.has('\\Flagged'),
        html: cleaned,
        hasRemoteImages: hasRemote(cleaned),
        text: mail.text || '',
        attachments: (mail.attachments || []).map((a, index) => ({ index, filename: a.filename || `attachment-${index + 1}`, contentType: a.contentType, size: a.size })).filter((a) => !inline.used.has(a.index)),
        _mail: mail,
      };
    } finally {
      lock.release();
    }
  });
}

export async function readAttachment({ folder, uid, index }) {
  const m = await readMessage({ folder, uid, markSeen: false });
  const a = m._mail.attachments?.[index];
  if (!a) throw notFound('That attachment no longer exists.');
  return { filename: a.filename || 'attachment', contentType: a.contentType || 'application/octet-stream', content: a.content };
}

export async function setFlags({ folder, uid, seen, flagged }) {
  return withImap(async (c) => {
    const lock = await c.getMailboxLock(folder);
    try {
      const apply = async (flag, on) => (on ? c.messageFlagsAdd(uid, [flag], { uid: true }) : c.messageFlagsRemove(uid, [flag], { uid: true }));
      if (typeof seen === 'boolean') await apply('\\Seen', seen);
      if (typeof flagged === 'boolean') await apply('\\Flagged', flagged);
    } finally {
      lock.release();
    }
  });
}

/** Moves a message to Trash; deleting from Trash itself removes it for good. */
export async function deleteMessage({ folder, uid }) {
  return withImap(async (c) => {
    const boxes = await c.list();
    const trash = boxes.find((b) => b.specialUse === '\\Trash') || boxes.find((b) => /^trash$/i.test(b.name));
    const lock = await c.getMailboxLock(folder);
    try {
      if (!trash || trash.path === folder) await c.messageDelete(uid, { uid: true });
      else await c.messageMove(uid, trash.path, { uid: true });
    } finally {
      lock.release();
    }
  });
}

const smtp = async () => (await lib('nodemailer', () => import('nodemailer'))).createTransport({
  host: config.mail.smtpHost,
  port: config.mail.smtpPort,
  secure: config.mail.smtpPort === 465,
  auth: { user: config.mail.user, pass: config.mail.password },
});

/**
 * Puts a message straight into the company inbox (IMAP "append") as a new unread email.
 * Nothing is sent over the internet, so it can't be delayed, bounced or marked as spam.
 */
export async function dropInInbox({ subject, text, replyTo }) {
  assertConfigured();
  const nodemailer = await lib('nodemailer', () => import('nodemailer'));
  const raw = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail({
    from: { name: 'Real Moving Canada Website', address: config.mail.user },
    to: config.mail.user,
    subject,
    text,
    ...(replyTo ? { replyTo } : {}),
    headers: { 'X-RMC-Source': 'website' },
  });
  await withImap(async (c) => { await c.append('INBOX', raw.message, []); });
}

/** A one-off email from the company mailbox to another address. Not filed in Sent. */
export async function sendNotification({ to, subject, text, replyTo }) {
  assertConfigured();
  await (await smtp()).sendMail({ from: { name: 'Real Moving Canada Website', address: config.mail.user }, to, subject, text, ...(replyTo ? { replyTo } : {}) });
}

const clean = (list) => (list || []).map((s) => String(s).trim()).filter(Boolean);

export async function sendMail({ to, cc, subject, text, inReplyTo, references }) {
  assertConfigured();
  const recipients = clean(to);
  if (!recipients.length) throw badRequest('Add at least one recipient.', { to: 'Add at least one recipient.' });
  const message = {
    from: { name: config.mail.fromName, address: config.mail.user },
    to: recipients,
    cc: clean(cc),
    subject,
    text,
    ...(inReplyTo ? { inReplyTo, references: [...clean(references), inReplyTo].join(' ') } : {}),
  };
  const nodemailer = await lib('nodemailer', () => import('nodemailer'));
  let info;
  try {
    info = await (await smtp()).sendMail(message);
  } catch (err) {
    throw unavailable(err?.responseCode === 535 ? 'The mailbox rejected the saved login. Check MAIL_USER and MAIL_PASSWORD.' : 'The email couldn’t be sent. Please try again.');
  }
  // Keep a copy in Sent, like a normal mail client. Failing to file it must not fail the send.
  try {
    const raw = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail({ ...message, messageId: info.messageId });
    await withImap(async (c) => {
      const boxes = await c.list();
      const sent = boxes.find((b) => b.specialUse === '\\Sent') || boxes.find((b) => /^sent/i.test(b.name));
      if (sent) await c.append(sent.path, raw.message, ['\\Seen']);
    });
  } catch { /* ignore */ }
  return { id: info.messageId };
}
