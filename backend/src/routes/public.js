import { Router } from 'express';
import { connectDb } from '../db.js';
import { config } from '../config.js';
import { QuoteRequest, Review, Activity } from '../models/index.js';
import { reference } from '../lib/ids.js';
import { unavailable } from '../lib/errors.js';
import { notifyStaff } from '../lib/notify.js';
import { quoteRequestSchema, reviewSchema, contactSchema } from '../lib/validation.js';
import { rateLimit } from '../middleware/security.js';

const router = Router();

const PROVINCES = [
  ['BC', 'British Columbia', 'West Coast'], ['AB', 'Alberta', 'Prairies'], ['SK', 'Saskatchewan', 'Prairies'],
  ['MB', 'Manitoba', 'Prairies'], ['ON', 'Ontario', 'Central Canada'], ['QC', 'Quebec', 'Central Canada'],
  ['NB', 'New Brunswick', 'Atlantic Canada'], ['NS', 'Nova Scotia', 'Atlantic Canada'], ['PE', 'Prince Edward Island', 'Atlantic Canada'],
  ['NL', 'Newfoundland and Labrador', 'Atlantic Canada'], ['YT', 'Yukon', 'Northern Canada'], ['NT', 'Northwest Territories', 'Northern Canada'],
  ['NU', 'Nunavut', 'Northern Canada'],
];

router.get('/service-areas', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ areas: PROVINCES.map(([code, name, region]) => ({ code, name, region, isActive: true, cities: [] })) });
});

/**
 * Instant estimates need the company's pricing (rates per home size, distance,
 * season and service). Until those rates are provided this answers 503, and the
 * website offers a quote request instead of an instant price.
 */
router.post('/estimate', () => {
  throw unavailable('Instant estimates aren’t available right now.');
});

/** Quote requests from the website. Saved for the team and linked to the customer's account. */
router.post('/quotes', rateLimit({ windowMs: 60 * 60 * 1000, max: 15 }), async (req, res) => {
  const data = quoteRequestSchema.parse(req.body);
  if (data._gotcha) return res.status(201).json({ reference: reference('QR') }); // spam trap: pretend success
  await connectDb();
  const request = await QuoteRequest.create({
    reference: reference('QR'),
    userId: req.user?._id,
    contact: { firstName: data.firstName, lastName: data.lastName, email: data.email, phone: data.phone, contactMethod: data.contactMethod },
    wantsAccount: data.createAccount,
    origin: data.origin,
    destination: data.destination,
    moveDate: data.moveDate,
    moveType: data.moveType,
    services: data.services,
    heavyItems: data.heavyItems,
    storageDetails: data.storageDetails,
    notes: data.notes,
  });
  if (req.user) await Activity.create({ userId: req.user._id, type: 'quote', title: 'Quote request submitted', reference: request.reference });
  const place = (p) => [p.address, p.city, p.province, p.postalCode].filter(Boolean).join(', ');
  const alert = await notifyStaff({
    replyTo: data.email,
    subject: `New quote request ${request.reference} — ${data.firstName} ${data.lastName}`,
    text: [
      `New quote request ${request.reference}`,
      '',
      `Name: ${data.firstName} ${data.lastName}`,
      `Email: ${data.email}`,
      `Phone: ${data.phone}`,
      `Prefers contact by: ${data.contactMethod || '—'}`,
      '',
      `Moving from: ${place(data.origin)} (${data.origin.propertyType || '—'}, ${data.origin.rooms || '—'})`,
      `Moving to: ${place(data.destination)} (${data.destination.propertyType || '—'}, ${data.destination.rooms || '—'})`,
      `Move date: ${data.moveDate}`,
      `Move type: ${data.moveType || '—'}`,
      `Services: ${data.services.join(', ') || '—'}`,
      `Heavy / oversized items: ${data.heavyItems || '—'}`,
      `Storage details: ${data.storageDetails || '—'}`,
      `Notes: ${data.notes || '—'}`,
      '',
      `Review and update it in the admin dashboard: ${config.frontendUrl}/admin/requests`,
    ].join('\n'),
  });
  await QuoteRequest.updateOne({ _id: request._id }, { notify: alert }).catch(() => {});
  res.status(201).json({ reference: request.reference });
});

router.get('/reviews', async (req, res) => {
  await connectDb();
  const limit = Math.min(Math.max(Number(req.query.limit) || 9, 1), 30);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const filter = { status: 'published' };
  const [reviews, total, stats] = await Promise.all([
    Review.find(filter).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit),
    Review.countDocuments(filter),
    Review.aggregate([{ $match: filter }, { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]),
  ]);
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    summary: { count: stats[0]?.count || 0, average: stats[0]?.average ?? null },
    reviews,
    pagination: { page, totalPages: Math.max(Math.ceil(total / limit), 1), total },
  });
});

router.post('/reviews', rateLimit({ windowMs: 60 * 60 * 1000, max: 5 }), async (req, res) => {
  const data = reviewSchema.parse(req.body);
  if (data._gotcha) return res.status(201).json({ ok: true });
  await connectDb();
  await Review.create({ name: data.name, email: data.email, rating: data.rating, title: data.title, body: data.body });
  await notifyStaff({
    replyTo: data.email,
    subject: `New review to approve — ${data.rating}/5 from ${data.name}`,
    text: `${data.name} (${data.email}) left a ${data.rating}/5 review:\n\n${data.title ? `${data.title}\n` : ''}${data.body}\n\nPublish or reject it: ${config.frontendUrl}/admin/reviews`,
  });
  res.status(201).json({ ok: true });
});

/** Messages from the contact page, emailed to the team's inbox. */
router.post('/contact', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }), async (req, res) => {
  const data = contactSchema.parse(req.body);
  if (data._gotcha) return res.status(201).json({ ok: true });
  const { sent } = await notifyStaff({
    replyTo: data.email,
    subject: `New contact message — ${data.firstName} ${data.lastName}${data.topic ? ` (${data.topic})` : ''}`,
    text: `From: ${data.firstName} ${data.lastName}\nEmail: ${data.email}\nPhone: ${data.phone || '—'}\nTopic: ${data.topic || '—'}\n\n${data.message}`,
  });
  if (!sent) throw unavailable('We couldn’t send your message right now. Please call us or try again in a few minutes.');
  res.status(201).json({ ok: true });
});

export default router;
