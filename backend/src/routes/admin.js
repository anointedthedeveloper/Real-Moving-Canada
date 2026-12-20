import { Router } from 'express';
import { z } from 'zod';
import { connectDb } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { QuoteRequest, Review, User } from '../models/index.js';

/** Staff dashboard data: incoming requests, reviews to moderate, and user management. */
const router = Router();
router.use(requireRole('admin', 'staff'));
router.use(async (_req, _res, next) => { await connectDb(); next(); });

const PER_PAGE = 20;
const page = (req) => Math.max(1, parseInt(req.query.page, 10) || 1);
const search = (req) => String(req.query.q || '').trim().slice(0, 80);
const regex = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const adminOnly = (req, _res, next) => (req.user.role === 'admin' ? next() : next(forbidden('Only admins can manage users.')));

router.get('/overview', async (_req, res) => {
  const week = new Date(Date.now() - 7 * 864e5);
  const [newRequests, reviewing, pendingReviews, users, newUsers, recent] = await Promise.all([
    QuoteRequest.countDocuments({ status: 'new' }),
    QuoteRequest.countDocuments({ status: 'reviewing' }),
    Review.countDocuments({ status: 'pending' }),
    User.countDocuments(),
    User.countDocuments({ createdAt: { $gte: week } }),
    QuoteRequest.find().sort({ createdAt: -1 }).limit(6),
  ]);
  res.json({ stats: { newRequests, reviewing, pendingReviews, users, newUsers }, recentRequests: recent });
});

router.get('/requests', async (req, res) => {
  const filter = {};
  const status = String(req.query.status || '');
  if (['new', 'reviewing', 'quoted', 'closed'].includes(status)) filter.status = status;
  const q = search(req);
  if (q) {
    const r = regex(q);
    filter.$or = [{ reference: r }, { 'contact.firstName': r }, { 'contact.lastName': r }, { 'contact.email': r }, { 'contact.phone': r }, { 'origin.city': r }, { 'destination.city': r }];
  }
  const p = page(req);
  const [items, total] = await Promise.all([
    QuoteRequest.find(filter).sort({ createdAt: -1 }).skip((p - 1) * PER_PAGE).limit(PER_PAGE),
    QuoteRequest.countDocuments(filter),
  ]);
  res.json({ items, total, page: p, perPage: PER_PAGE });
});

router.patch('/requests/:reference', async (req, res) => {
  const body = z.object({ status: z.enum(['new', 'reviewing', 'quoted', 'closed']) }).safeParse(req.body);
  if (!body.success) throw badRequest('Choose a valid status.');
  const doc = await QuoteRequest.findOneAndUpdate({ reference: req.params.reference }, { status: body.data.status }, { new: true });
  if (!doc) throw notFound('That request no longer exists.');
  res.json({ request: doc });
});

router.delete('/requests/:reference', async (req, res) => {
  const doc = await QuoteRequest.findOneAndDelete({ reference: req.params.reference });
  if (!doc) throw notFound('That request no longer exists.');
  res.json({ ok: true });
});

router.get('/reviews', async (req, res) => {
  const status = ['pending', 'published', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const items = await Review.find({ status }).sort({ createdAt: -1 }).limit(100);
  // The public JSON hides emails and full names; staff need both to moderate.
  res.json({ items: items.map((r) => ({ id: String(r._id), name: r.name, email: r.email, rating: r.rating, title: r.title, body: r.body, status: r.status, createdAt: r.createdAt })) });
});

router.patch('/reviews/:id', async (req, res) => {
  const body = z.object({ status: z.enum(['pending', 'published', 'rejected']) }).safeParse(req.body);
  if (!body.success || !/^[a-f\d]{24}$/i.test(req.params.id)) throw badRequest('Choose a valid status.');
  const doc = await Review.findByIdAndUpdate(req.params.id, { status: body.data.status, publishedAt: body.data.status === 'published' ? new Date() : undefined }, { new: true });
  if (!doc) throw notFound('That review no longer exists.');
  res.json({ ok: true });
});

router.get('/users', adminOnly, async (req, res) => {
  const filter = {};
  if (['customer', 'staff', 'admin'].includes(req.query.role)) filter.role = req.query.role;
  const q = search(req);
  if (q) { const r = regex(q); filter.$or = [{ firstName: r }, { lastName: r }, { email: r }, { phone: r }]; }
  const p = page(req);
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * PER_PAGE).limit(PER_PAGE),
    User.countDocuments(filter),
  ]);
  res.json({ items, total, page: p, perPage: PER_PAGE });
});

router.patch('/users/:id', adminOnly, async (req, res) => {
  const body = z.object({ role: z.enum(['customer', 'staff', 'admin']) }).safeParse(req.body);
  if (!body.success || !/^[a-f\d]{24}$/i.test(req.params.id)) throw badRequest('Choose a valid role.');
  if (req.params.id === String(req.user._id)) throw badRequest('You can’t change your own role.');
  const doc = await User.findByIdAndUpdate(req.params.id, { role: body.data.role }, { new: true });
  if (!doc) throw notFound('That user no longer exists.');
  res.json({ user: doc });
});

/** Removes an account (for example a test user). Admins only; you can't delete yourself. */
router.delete('/users/:id', adminOnly, async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw badRequest('That user link isn’t valid.');
  if (req.params.id === String(req.user._id)) throw badRequest('You can’t delete your own account.');
  const doc = await User.findByIdAndDelete(req.params.id);
  if (!doc) throw notFound('That user no longer exists.');
  res.json({ ok: true });
});

export default router;
