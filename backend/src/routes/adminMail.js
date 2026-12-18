import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { badRequest } from '../lib/errors.js';
import { listFolders, listMessages, readMessage, readAttachment, setFlags, deleteMessage, sendMail } from '../lib/mailbox.js';

/** Admin inbox: staff and admins can read and answer the company mailbox. */
const router = Router();
router.use(requireRole('admin', 'staff'));

const folderOf = (req) => {
  const f = String(req.query.folder || 'INBOX');
  if (!f || f.length > 200) throw badRequest('Choose a folder.');
  return f;
};
const uidOf = (req) => {
  const uid = Number(req.params.uid);
  if (!Number.isInteger(uid) || uid < 1) throw badRequest('That message link isn’t valid.');
  return uid;
};

router.get('/folders', async (_req, res) => {
  res.json({ folders: await listFolders() });
});

router.get('/messages', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const query = String(req.query.q || '').trim().slice(0, 100);
  res.json(await listMessages({ folder: folderOf(req), page, query }));
});

router.get('/messages/:uid', async (req, res) => {
  const { _mail, ...message } = await readMessage({ folder: folderOf(req), uid: uidOf(req) });
  res.json({ message });
});

router.get('/messages/:uid/attachments/:index', async (req, res) => {
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 0) throw badRequest('That attachment link isn’t valid.');
  const a = await readAttachment({ folder: folderOf(req), uid: uidOf(req), index });
  const safeName = a.filename.replace(/[^\w.\- ]+/g, '_');
  res.set({ 'Content-Type': a.contentType, 'Content-Disposition': `attachment; filename="${safeName}"`, 'X-Content-Type-Options': 'nosniff' });
  res.send(a.content);
});

const flagsSchema = z.object({ seen: z.boolean().optional(), flagged: z.boolean().optional() });
router.post('/messages/:uid/flags', async (req, res) => {
  const body = flagsSchema.safeParse(req.body);
  if (!body.success) throw badRequest('Nothing to update.');
  await setFlags({ folder: folderOf(req), uid: uidOf(req), ...body.data });
  res.json({ ok: true });
});

router.delete('/messages/:uid', async (req, res) => {
  await deleteMessage({ folder: folderOf(req), uid: uidOf(req) });
  res.json({ ok: true });
});

const emailList = z.array(z.string().trim().email('Enter a valid email address.')).max(20);
const sendSchema = z.object({
  to: emailList.min(1, 'Add at least one recipient.'),
  cc: emailList.optional(),
  subject: z.string().trim().min(1, 'Add a subject.').max(200),
  text: z.string().trim().min(1, 'Write a message.').max(50000),
  inReplyTo: z.string().max(500).optional(),
  references: z.array(z.string().max(500)).max(50).optional(),
});
router.post('/send', async (req, res) => {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    const fields = {};
    for (const i of parsed.error.issues) fields[String(i.path[0] ?? 'form')] ||= i.message;
    throw badRequest(Object.values(fields)[0], fields);
  }
  res.status(201).json(await sendMail(parsed.data));
});

export default router;
