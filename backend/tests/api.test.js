import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

let mongo;
let app;
let models;
let disconnectDb;
const emails = [];

before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  process.env.JWT_SECRET = 'test-secret-that-is-definitely-longer-than-32-chars';
  process.env.FRONTEND_URL = 'https://realmovingcanada.ca';
  process.env.CORS_ORIGINS = 'https://www.realmovingcanada.ca,http://localhost:5173';
  // Capture outgoing emails (no RESEND_API_KEY in tests, so they are logged).
  const info = console.info;
  console.info = (msg, ...rest) => (String(msg).startsWith('[email:not-sent]') ? emails.push(String(msg)) : info(msg, ...rest));
  ({ default: app } = await import('../src/app.js'));
  models = await import('../src/models/index.js');
  ({ disconnectDb } = await import('../src/db.js'));
});

after(async () => {
  await disconnectDb();
  await mongo.stop();
});

const XHR = { 'X-Requested-With': 'XMLHttpRequest' };
const agent = () => request.agent(app);
const signup = (a, overrides = {}) => a.post('/api/auth/signup').set(XHR).send({ firstName: 'Ada', lastName: 'Mover', email: 'ada@example.com', password: 'correct horse', ...overrides });

const quoteBody = (overrides = {}) => ({
  firstName: 'Ada', lastName: 'Mover', email: 'quote@example.com', phone: '306 555 0123', contactMethod: 'email',
  origin: { city: 'Saskatoon', province: 'SK' }, destination: { city: 'Calgary', province: 'AB' },
  moveDate: '2030-06-01', moveType: 'long_distance', services: ['packing_unpacking'], ...overrides,
});

describe('platform', () => {
  test('health check and JSON 404 for unknown API routes', async () => {
    assert.deepEqual((await request(app).get('/api/health')).body, { ok: true });
    const res = await request(app).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.message, 'Not found.');
  });

  test('state-changing requests without the AJAX header are blocked (CSRF)', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' });
    assert.equal(res.status, 403);
  });

  test('CORS allows the website origins only', async () => {
    const ok = await request(app).options('/api/auth/login').set('Origin', 'https://realmovingcanada.ca').set('Access-Control-Request-Method', 'POST');
    assert.equal(ok.headers['access-control-allow-origin'], 'https://realmovingcanada.ca');
    assert.equal(ok.headers['access-control-allow-credentials'], 'true');
    const bad = await request(app).options('/api/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    assert.equal(bad.headers['access-control-allow-origin'], undefined);
    const blocked = await request(app).post('/api/auth/login').set(XHR).set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'x' });
    assert.equal(blocked.status, 403);
  });

  test('validation errors come back per field', async () => {
    const res = await request(app).post('/api/auth/signup').set(XHR).send({ firstName: '', lastName: 'X', email: 'nope', password: 'short' });
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.firstName);
    assert.ok(res.body.error.fields.email);
    assert.ok(res.body.error.fields.password);
  });
});

describe('accounts', () => {
  test('sign up starts a session and hides the password hash', async () => {
    const a = agent();
    const res = await signup(a);
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, 'ada@example.com');
    assert.equal(res.body.user.passwordHash, undefined);
    assert.match(res.headers['set-cookie'][0], /rmc_session=.*HttpOnly/i);
    const session = await a.get('/api/auth/session');
    assert.equal(session.body.user.firstName, 'Ada');
  });

  test('duplicate email is rejected on the email field', async () => {
    const res = await signup(agent());
    assert.equal(res.status, 409);
    assert.ok(res.body.error.fields.email);
  });

  test('login, wrong password, logout', async () => {
    const a = agent();
    assert.equal((await a.post('/api/auth/login').set(XHR).send({ email: 'ada@example.com', password: 'wrong pass' })).status, 401);
    assert.equal((await a.post('/api/auth/login').set(XHR).send({ email: 'nobody@example.com', password: 'whatever1' })).status, 401);
    const ok = await a.post('/api/auth/login').set(XHR).send({ email: 'ADA@example.com', password: 'correct horse', remember: true });
    assert.equal(ok.status, 200);
    assert.match(ok.headers['set-cookie'][0], /Max-Age=2592000/);
    assert.equal((await a.post('/api/auth/logout').set(XHR)).status, 204);
    assert.equal((await a.get('/api/auth/session')).body.user, null);
  });

  test('account locks after repeated failed logins', async () => {
    await signup(agent(), { email: 'lock@example.com' });
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').set(XHR).send({ email: 'lock@example.com', password: 'bad password' });
    const res = await request(app).post('/api/auth/login').set(XHR).send({ email: 'lock@example.com', password: 'correct horse' });
    assert.equal(res.status, 429);
  });

  test('password reset: email link, one-time token, old sessions signed out', async () => {
    const old = agent();
    await signup(old, { email: 'reset@example.com' });
    emails.length = 0;
    assert.equal((await request(app).post('/api/auth/forgot-password').set(XHR).send({ email: 'reset@example.com' })).status, 200);
    assert.equal((await request(app).post('/api/auth/forgot-password').set(XHR).send({ email: 'unknown@example.com' })).status, 200);
    assert.equal(emails.length, 1, 'only the real account gets an email');
    const token = decodeURIComponent(emails[0].match(/token=([^\s]+)/)[1]);
    await new Promise((r) => setTimeout(r, 1100)); // reset must be later than the old session
    assert.equal((await request(app).post('/api/auth/reset-password').set(XHR).send({ token, password: 'brand new pass' })).status, 200);
    assert.equal((await request(app).post('/api/auth/reset-password').set(XHR).send({ token, password: 'another pass' })).status, 400, 'token is single use');
    assert.equal((await old.get('/api/auth/session')).body.user, null, 'old session no longer valid');
    assert.equal((await request(app).post('/api/auth/login').set(XHR).send({ email: 'reset@example.com', password: 'brand new pass' })).status, 200);
  });
});

describe('quote requests', () => {
  test('saved with a reference, and linked when the customer signs up', async () => {
    const res = await request(app).post('/api/public/quotes').set(XHR).send(quoteBody());
    assert.equal(res.status, 201);
    assert.match(res.body.reference, /^QR-[A-Z0-9]{6}$/);
    const a = agent();
    await signup(a, { email: 'quote@example.com' });
    const moves = await a.get('/api/portal/moves');
    assert.equal(moves.body.moves.length, 1);
    assert.equal(moves.body.moves[0].status, 'Draft');
    assert.equal(moves.body.moves[0].origin.city, 'Saskatoon');
  });

  test('invalid requests are rejected with field errors', async () => {
    const res = await request(app).post('/api/public/quotes').set(XHR).send(quoteBody({ email: 'bad', moveDate: '' }));
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.email);
    assert.ok(res.body.error.fields.moveDate);
  });

  test('instant estimate reports unavailable until pricing is configured', async () => {
    assert.equal((await request(app).post('/api/public/estimate').set(XHR).send({})).status, 503);
  });
});

describe('customer portal', () => {
  test('requires sign-in', async () => {
    assert.equal((await request(app).get('/api/portal/overview')).status, 401);
  });

  test('shows only the customer’s own records; quotes can be accepted once', async () => {
    const a = agent();
    const { body } = await signup(a, { email: 'portal@example.com' });
    const user = await models.User.findOne({ email: body.user.email });
    const other = await models.User.findOne({ email: 'ada@example.com' });
    await models.Quote.create({ reference: 'Q-MINE01', userId: user._id, totalCents: 150000, status: 'Ready', services: ['Packing'] });
    await models.Quote.create({ reference: 'Q-THEIRS', userId: other._id, totalCents: 99900, status: 'Ready' });
    await models.Conversation.create({ reference: 'MSG-TEST01', userId: user._id, subject: 'Move details', messages: [{ from: 'team', body: 'Hello!' }] });

    const quotes = (await a.get('/api/portal/quotes')).body.quotes;
    assert.equal(quotes.length, 1);
    assert.equal(quotes[0].id, 'Q-MINE01');
    assert.equal(quotes[0].total, 1500);
    assert.equal(quotes[0].userId, undefined);

    assert.equal((await a.post('/api/portal/quotes/Q-THEIRS/accept').set(XHR)).status, 404, 'cannot touch another customer’s quote');
    assert.equal((await a.post('/api/portal/quotes/Q-MINE01/accept').set(XHR)).status, 200);
    assert.equal((await a.post('/api/portal/quotes/Q-MINE01/accept').set(XHR)).status, 409);

    const sent = await a.post('/api/portal/messages/MSG-TEST01').set(XHR).send({ body: 'Thanks!' });
    assert.equal(sent.status, 201);
    assert.equal(sent.body.conversation.messages.length, 2);

    const overview = (await a.get('/api/portal/overview')).body;
    assert.equal(overview.summary.quoteStatus, 'Accepted');
    assert.ok(overview.activity.some((x) => x.title === 'Quote accepted'));
  });

  test('profile and notification settings can be updated', async () => {
    const a = agent();
    await signup(a, { email: 'profile@example.com' });
    const res = await a.put('/api/portal/profile').set(XHR).send({ firstName: 'Ada', lastName: 'Lovelace', email: 'profile@example.com', phone: '306 555 0199', city: 'Regina', province: 'SK' });
    assert.equal(res.status, 200);
    assert.equal((await a.get('/api/portal/profile')).body.profile.city, 'Regina');
    const dup = await a.put('/api/portal/profile').set(XHR).send({ firstName: 'Ada', lastName: 'L', email: 'ada@example.com' });
    assert.equal(dup.status, 409);
    const s = await a.put('/api/portal/settings').set(XHR).send({ notifications: { moveUpdates: false, quoteUpdates: true, paymentUpdates: true, documentUpdates: true } });
    assert.equal(s.body.notifications.moveUpdates, false);
  });

  test('payments and uploads report unavailable until providers are set up', async () => {
    const a = agent();
    await a.post('/api/auth/login').set(XHR).send({ email: 'profile@example.com', password: 'correct horse' });
    assert.equal((await a.post('/api/portal/payments').set(XHR).send({})).status, 503);
    assert.equal((await a.post('/api/portal/documents').set(XHR).send({})).status, 503);
  });
});

describe('reviews', () => {
  test('submitted reviews stay private until published', async () => {
    assert.equal((await request(app).post('/api/public/reviews').set(XHR).send({ name: 'Sam Lee', email: 'sam@example.com', rating: 5, body: 'Great crew, careful with everything we owned.' })).status, 201);
    assert.equal((await request(app).get('/api/public/reviews')).body.reviews.length, 0);
    await models.Review.updateOne({ email: 'sam@example.com' }, { status: 'published', publishedAt: new Date() });
    const res = await request(app).get('/api/public/reviews');
    assert.equal(res.body.reviews.length, 1);
    assert.equal(res.body.reviews[0].displayName, 'Sam L.');
    assert.equal(res.body.reviews[0].email, undefined);
    assert.equal(res.body.summary.average, 5);
  });
});

describe('admin mail', () => {
  test('only staff and admins can use the mailbox', async () => {
    assert.equal((await request(app).get('/api/admin/mail/folders')).status, 401);
    const a = agent();
    await signup(a, { email: 'customer-mail@example.com' });
    assert.equal((await a.get('/api/admin/mail/folders')).status, 403);
    assert.equal((await a.post('/api/admin/mail/send').set(XHR).send({ to: ['x@example.com'], subject: 's', text: 't' })).status, 403);
  });

  test('staff get a clear message when the mailbox password is not set', async () => {
    const a = agent();
    await signup(a, { email: 'staff-mail@example.com' });
    await models.User.updateOne({ email: 'staff-mail@example.com' }, { role: 'staff' });
    const res = await a.get('/api/admin/mail/folders');
    assert.equal(res.status, 503);
    assert.match(res.body.error.message, /MAIL_PASSWORD/);
    const bad = await a.post('/api/admin/mail/send').set(XHR).send({ to: ['not-an-email'], subject: 's', text: 't' });
    assert.equal(bad.status, 400);
    assert.equal((await a.get('/api/admin/mail/messages/abc')).status, 400);
  });
});

describe('admin dashboard', () => {
  // Users are created directly (sign-up is rate limited) and then log in like anyone else.
  const loginAs = async (email, role = 'customer') => {
    const { default: bcrypt } = await import('bcryptjs');
    await models.User.create({ firstName: 'Test', lastName: 'User', email, role, passwordHash: await bcrypt.hash('correct horse', 4) });
    const a = agent();
    const res = await a.post('/api/auth/login').set(XHR).send({ email, password: 'correct horse' });
    assert.equal(res.status, 200);
    return a;
  };

  test('staff see requests and can update status; customers cannot', async () => {
    const customer = await loginAs('cust-dash@example.com');
    assert.equal((await customer.get('/api/admin/overview')).status, 403);

    const pub = await request(app).post('/api/public/quotes').set(XHR).send(quoteBody({ email: 'lead@example.com' }));
    assert.equal(pub.status, 201);
    const staff = await loginAs('staff-dash@example.com', 'staff');
    const ov = await staff.get('/api/admin/overview');
    assert.equal(ov.status, 200);
    assert.ok(ov.body.stats.newRequests >= 1);
    const list = await staff.get('/api/admin/requests?q=lead@example.com');
    assert.equal(list.body.total, 1);
    const ref = list.body.items[0].reference;
    const upd = await staff.patch(`/api/admin/requests/${ref}`).set(XHR).send({ status: 'reviewing' });
    assert.equal(upd.body.request.status, 'reviewing');
    assert.equal((await staff.patch(`/api/admin/requests/${ref}`).set(XHR).send({ status: 'bogus' })).status, 400);
  });

  test('only admins manage users, and not their own role', async () => {
    const staff = await loginAs('staff2-dash@example.com', 'staff');
    assert.equal((await staff.get('/api/admin/users')).status, 403);
    const admin = await loginAs('admin-dash@example.com', 'admin');
    const users = await admin.get('/api/admin/users?q=cust-dash');
    assert.equal(users.body.total, 1);
    assert.ok(!('passwordHash' in users.body.items[0]));
    const id = users.body.items[0].id;
    assert.equal((await admin.patch(`/api/admin/users/${id}`).set(XHR).send({ role: 'staff' })).body.user.role, 'staff');
    const me = (await admin.get('/api/admin/users?q=admin-dash')).body.items[0].id;
    assert.equal((await admin.patch(`/api/admin/users/${me}`).set(XHR).send({ role: 'customer' })).status, 400);
  });
});

describe('website notifications', () => {
  test('contact messages are validated and need a working mail path', async () => {
    const bad = await request(app).post('/api/public/contact').set(XHR).send({ firstName: 'A', lastName: 'B', email: 'nope', message: 'hi' });
    assert.equal(bad.status, 400);
    // No mailbox or Resend key in tests: the message can't be delivered, so the visitor is told instead of a false success.
    const res = await request(app).post('/api/public/contact').set(XHR).send({ firstName: 'Ada', lastName: 'Mover', email: 'ada@example.com', message: 'Do you move pianos?' });
    assert.equal(res.status, 503);
    assert.equal((await request(app).post('/api/public/contact').set(XHR).send({ firstName: 'x', lastName: 'y', email: 'x@y.co', message: 'spam spam', _gotcha: 'bot' })).status, 201);
  });

  test('a quote is saved even when the notification email cannot be sent', async () => {
    const res = await request(app).post('/api/public/quotes').set(XHR).send(quoteBody({ email: 'notify@example.com' }));
    assert.equal(res.status, 201);
  });
});

describe('admin deletes', () => {
  test('staff can delete a request; only admins can delete users, never themselves', async () => {
    const { default: bcrypt } = await import('bcryptjs');
    const make = async (email, role) => {
      await models.User.create({ firstName: 'T', lastName: 'U', email, role, passwordHash: await bcrypt.hash('correct horse', 4) });
      const a = agent();
      assert.equal((await a.post('/api/auth/login').set(XHR).send({ email, password: 'correct horse' })).status, 200);
      return a;
    };
    const staff = await make('del-staff@example.com', 'staff');
    const admin = await make('del-admin@example.com', 'admin');
    await models.User.create({ firstName: 'Tmp', lastName: 'Person', email: 'tmp-delete@example.com', passwordHash: 'x' });

    const q = await request(app).post('/api/public/quotes').set(XHR).send(quoteBody({ email: 'delete-me@example.com' }));
    assert.equal((await staff.delete(`/api/admin/requests/${q.body.reference}`).set(XHR)).status, 200);
    assert.equal((await staff.delete(`/api/admin/requests/${q.body.reference}`).set(XHR)).status, 404);

    const tmp = await models.User.findOne({ email: 'tmp-delete@example.com' });
    assert.equal((await staff.delete(`/api/admin/users/${tmp.id}`).set(XHR)).status, 403);
    assert.equal((await admin.delete(`/api/admin/users/${tmp.id}`).set(XHR)).status, 200);
    const me = await models.User.findOne({ email: 'del-admin@example.com' });
    assert.equal((await admin.delete(`/api/admin/users/${me.id}`).set(XHR)).status, 400);
  });
});
