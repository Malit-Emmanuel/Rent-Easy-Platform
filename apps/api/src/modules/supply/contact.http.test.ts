import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { bootApp } from '../../test-utils/http';

const t = process.env.DATABASE_URL ? test : test.skip;
const costs = { rent: 45000, deposit: 90000, utilityDeposit: 5000, serviceCharge: 3000, agentFee: 0 };

t('tenant enquiries and listing reports: switch, consent, privacy, limits and human decisions', async (ctx) => {
  const saved = { c: process.env.TENANT_CONTACT_ENABLED, e: process.env.ENQUIRY_MAX_PER_DAY };
  delete process.env.TENANT_CONTACT_ENABLED; delete process.env.ENQUIRY_MAX_PER_DAY;
  const h = await bootApp();
  try {
    const mgr = await h.login();
    const org = (await h.call('POST', '/orgs', { name: 'Contact Managers', kind: 'management_firm' }, mgr.accessToken)).body;
    const node = (await h.call('GET', '/nodes', undefined, mgr.accessToken)).body[0];
    const prop = (await h.call('POST', `/orgs/${org.id}/properties`, { name: 'Contact Court', addressText: 'Secret Lane 9', nodeId: node.id, latitude: -1.29, longitude: 36.78 }, mgr.accessToken)).body;
    const listing = async (label: string, publish = true) => {
      const u = (await h.call('POST', `/orgs/${org.id}/properties/${prop.id}/units`, { label, bedrooms: 1 }, mgr.accessToken)).body;
      const l = (await h.call('POST', `/orgs/${org.id}/properties/${prop.id}/units/${u.id}/listings`, costs, mgr.accessToken)).body;
      if (publish) await h.call('POST', `/orgs/${org.id}/listings/${l.id}/publish`, undefined, mgr.accessToken);
      return l.id as string;
    };
    const A = await listing('C1'), B = await listing('C2'), D = await listing('C3', false), R = await listing('C4'), S = await listing('C5'), W = await listing('C6');
    const tenant = await h.login(), tenant2 = await h.login(), outsider = await h.login();
    const tid = await h.userId(tenant.p);
    await h.pool.query(`UPDATE identity.users SET full_name='Amina Wanjiru' WHERE id=$1`, [tid]);
    const mkAdmin = async () => { const p = h.newPhone(), id = randomUUID(); await h.pool.query(`INSERT INTO identity.users (id, phone) VALUES ($1,$2)`, [id, p]); await h.pool.query(`INSERT INTO identity.platform_roles (user_id, role) VALUES ($1,'super_admin')`, [id]); return h.login(p); };
    const admin = await mkAdmin();
    const enq = (tok: string, body: any) => h.call('POST', '/me/enquiries', body, tok);
    const rep = (tok: string, body: any) => h.call('POST', '/me/listing-reports', body, tok);

    await ctx.test('switch off: sending an enquiry or a report behaves as if it does not exist; reading your own list still works', async () => {
      assert.equal((await enq(tenant.accessToken, { listingId: A, message: 'Hi', sharePhone: false })).status, 404);
      assert.equal((await rep(tenant.accessToken, { listingId: A, reason: 'fake_or_scam' })).status, 404);
      const mine = await h.call('GET', '/me/enquiries', undefined, tenant.accessToken);
      assert.equal(mine.status, 200); assert.deepEqual(mine.body, { enquiries: [], reports: [] });
    });

    process.env.TENANT_CONTACT_ENABLED = 'true';

    await ctx.test('sign-in is needed, and the public listing page is told whether contact is open', async () => {
      assert.equal((await h.call('POST', '/me/enquiries', { listingId: A, message: 'Hi', sharePhone: false })).status, 401);
      assert.equal((await h.call('POST', '/me/listing-reports', { listingId: A, reason: 'wrong_price' })).status, 401);
      const saved2 = process.env.PUBLIC_SEARCH_ENABLED; process.env.PUBLIC_SEARCH_ENABLED = 'true';
      try {
        assert.equal((await h.call('GET', `/public/listings/${A}`)).body.contactOpen, true);
        process.env.TENANT_CONTACT_ENABLED = 'false';
        assert.equal((await h.call('GET', `/public/listings/${A}`)).body.contactOpen, false);
      } finally { process.env.TENANT_CONTACT_ENABLED = 'true'; saved2 === undefined ? delete process.env.PUBLIC_SEARCH_ENABLED : (process.env.PUBLIC_SEARCH_ENABLED = saved2); }
    });

    await ctx.test('input is checked: phone sharing must be an explicit yes or no, message 1 to 500 characters', async () => {
      for (const bad of [{ listingId: A, message: 'Hi' }, { listingId: A, message: 'Hi', sharePhone: 'yes' }, { listingId: A, message: '  ', sharePhone: false }, { listingId: A, message: 'x'.repeat(501), sharePhone: false }, { listingId: 'x', message: 'Hi', sharePhone: false }, {}])
        assert.equal((await enq(tenant.accessToken, bad)).status, 400, JSON.stringify(bad));
    });

    await ctx.test('only a home the public can see may be contacted: drafts and unknown ids are refused', async () => {
      assert.equal((await enq(tenant.accessToken, { listingId: D, message: 'Hi', sharePhone: false })).status, 404);
      assert.equal((await enq(tenant.accessToken, { listingId: randomUUID(), message: 'Hi', sharePhone: false })).status, 404);
    });

    await ctx.test('a member of the owning organisation cannot contact or report their own listing', async () => {
      assert.equal((await enq(mgr.accessToken, { listingId: A, message: 'Hi', sharePhone: false })).status, 403);
      assert.equal((await rep(mgr.accessToken, { listingId: A, reason: 'wrong_price' })).status, 403);
    });

    let first = '';
    await ctx.test('an enquiry is saved; asking again before an answer is refused; the record holds no message text or phone number', async () => {
      const r = await enq(tenant.accessToken, { listingId: A, message: 'Is it still free? I can view on Saturday.', sharePhone: false });
      assert.equal(r.status, 201, JSON.stringify(r.body)); first = r.body.id;
      assert.equal((await enq(tenant.accessToken, { listingId: A, message: 'Hello again', sharePhone: false })).status, 409);
      const a = (await h.pool.query(`SELECT metadata FROM governance.audit_events WHERE action='enquiry.created' AND subject_id=$1`, [A])).rows[0];
      const raw = JSON.stringify(a.metadata);
      assert.ok(!raw.includes('still free') && !raw.includes(tenant.p), 'no contents in the audit record'); assert.equal(a.metadata.sharePhone, false);
    });

    await ctx.test('the manager sees the first name, but the phone number only when this enquiry said yes', async () => {
      const t2 = await enq(tenant2.accessToken, { listingId: B, message: 'Can I call you?', sharePhone: true }); assert.equal(t2.status, 201);
      const inbox = (await h.call('GET', `/orgs/${org.id}/enquiries`, undefined, mgr.accessToken)).body;
      const e1 = inbox.items.find((x: any) => x.id === first), e2 = inbox.items.find((x: any) => x.id === t2.body.id);
      assert.deepEqual(e1.tenant, { name: 'Amina', phone: null }); assert.deepEqual(e2.tenant, { name: null, phone: tenant2.p });
      assert.ok(!JSON.stringify(e1).includes(tenant.p), 'the phone is nowhere in the first enquiry');
      assert.ok(inbox.newCount >= 2);
    });

    await ctx.test('only members of the organisation can read or act on its enquiries', async () => {
      assert.equal((await h.call('GET', `/orgs/${org.id}/enquiries`, undefined, outsider.accessToken)).status, 403);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/seen`, undefined, outsider.accessToken)).status, 403);
      const other = (await h.call('POST', '/orgs', { name: 'Other Firm', kind: 'agency' }, outsider.accessToken)).body;
      assert.equal((await h.call('POST', `/orgs/${other.id}/enquiries/${first}/seen`, undefined, outsider.accessToken)).status, 404, 'another organisation\'s enquiry is not found');
    });

    await ctx.test('seen, then answered; the tenant reads the answer in the app; moves out of order are refused; a new enquiry is then allowed', async () => {
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/seen`, undefined, mgr.accessToken)).status, 201);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/seen`, undefined, mgr.accessToken)).status, 409);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/reply`, { reply: '' }, mgr.accessToken)).status, 400);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/reply`, { reply: 'Yes, it is free. Viewing on Saturday at 10am.' }, mgr.accessToken)).status, 201);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/reply`, { reply: 'again' }, mgr.accessToken)).status, 409);
      const mine = (await h.call('GET', '/me/enquiries', undefined, tenant.accessToken)).body.enquiries.find((x: any) => x.id === first);
      assert.equal(mine.status, 'replied'); assert.match(mine.reply, /Saturday at 10am/); assert.equal(mine.stillListed, true); assert.equal(mine.sharePhone, false);
      assert.equal((await h.call('POST', `/orgs/${org.id}/enquiries/${first}/close`, undefined, mgr.accessToken)).status, 201);
      assert.equal((await enq(tenant.accessToken, { listingId: A, message: 'Thanks, one more question', sharePhone: false })).status, 201);
      assert.ok(!JSON.stringify((await h.call('GET', '/me/enquiries', undefined, tenant2.accessToken)).body).includes('Saturday'), 'a different tenant never sees it');
    });

    await ctx.test('a person can start only a limited number of enquiries in a day', async () => {
      process.env.ENQUIRY_MAX_PER_DAY = '2';
      try {
        const p = await h.login();
        assert.equal((await enq(p.accessToken, { listingId: A, message: 'one', sharePhone: false })).status, 201);
        assert.equal((await enq(p.accessToken, { listingId: B, message: 'two', sharePhone: false })).status, 201);
        assert.equal((await enq(p.accessToken, { listingId: R, message: 'three', sharePhone: false })).status, 429);
      } finally { delete process.env.ENQUIRY_MAX_PER_DAY; }
    });

    let report = '';
    await ctx.test('a report needs a reason ("other" needs a note); one open report per person per listing', async () => {
      assert.equal((await rep(tenant.accessToken, { listingId: R, reason: 'spam' })).status, 400);
      assert.equal((await rep(tenant.accessToken, { listingId: R, reason: 'other' })).status, 400);
      const r = await rep(tenant.accessToken, { listingId: R, reason: 'fake_or_scam', note: 'The photos belong to another house' }); assert.equal(r.status, 201); report = r.body.id;
      assert.equal((await rep(tenant.accessToken, { listingId: R, reason: 'wrong_price' })).status, 409);
      assert.equal((await rep(tenant2.accessToken, { listingId: R, reason: 'fake_or_scam' })).status, 201);
    });

    await ctx.test('the manager sees what was reported but never who reported it', async () => {
      const list = (await h.call('GET', `/orgs/${org.id}/listing-reports`, undefined, mgr.accessToken)).body;
      const mineR = list.filter((x: any) => x.listingId === R); assert.equal(mineR.length, 2);
      const raw = JSON.stringify(list);
      for (const bad of [tenant.p, tenant2.p, tid, 'reporter', 'Amina']) assert.ok(!raw.includes(bad), `${bad} must not appear`);
      assert.equal((await h.call('GET', `/orgs/${org.id}/listing-reports`, undefined, outsider.accessToken)).status, 403);
    });

    await ctx.test('only administrators see the queue; the listing with most open "fake or scam" reports comes first; nothing is hidden automatically', async () => {
      assert.equal((await h.call('GET', '/admin/listing-reports', undefined, tenant.accessToken)).status, 403);
      const q = (await h.call('GET', '/admin/listing-reports?status=open', undefined, admin.accessToken)).body;
      const ours = q.filter((x: any) => x.listingId === R); assert.equal(ours.length, 2);
      assert.equal(ours[0].fakeOpenOnListing, 2); assert.equal(ours[0].organisation, 'Contact Managers');
      assert.equal((await h.pool.query(`SELECT status FROM supply.listings WHERE id=$1`, [R])).rows[0].status, 'published', 'still published until a person decides');
      assert.ok(!JSON.stringify(q).includes(tenant.p), 'the reporter\'s phone is not shown to the administrator');
    });

    await ctx.test('a decision needs a note; the person who filed a report cannot decide it; withdrawing needs "upheld"', async () => {
      assert.equal((await h.call('POST', `/admin/listing-reports/${report}/decision`, { decision: 'dismissed' }, admin.accessToken)).status, 400);
      assert.equal((await h.call('POST', `/admin/listing-reports/${report}/decision`, { decision: 'dismissed', withdrawListing: true, note: 'not allowed' }, admin.accessToken)).status, 400);
      assert.equal((await h.call('POST', `/admin/listing-reports/${report}/decision`, { decision: 'upheld', note: 'long enough' }, tenant.accessToken)).status, 403);
      const adminTenant = await mkAdmin(); const rr = await rep(adminTenant.accessToken, { listingId: S, reason: 'wrong_details', note: 'Wrong floor' });
      assert.equal(rr.status, 201);
      assert.equal((await h.call('POST', `/admin/listing-reports/${rr.body.id}/decision`, { decision: 'upheld', note: 'I filed this myself' }, adminTenant.accessToken)).status, 403);
    });

    await ctx.test('upholding with withdrawal takes the listing off search; the decision and the withdrawal are recorded; it cannot be decided twice', async () => {
      const d = await h.call('POST', `/admin/listing-reports/${report}/decision`, { decision: 'upheld', withdrawListing: true, note: 'Photos are of another property; manager informed' }, admin.accessToken);
      assert.equal(d.status, 201, JSON.stringify(d.body)); assert.deepEqual(d.body, { id: report, status: 'upheld', withdrewListing: true });
      assert.equal((await h.pool.query(`SELECT status FROM supply.listings WHERE id=$1`, [R])).rows[0].status, 'withdrawn');
      assert.equal((await h.pool.query(`SELECT count(*)::int n FROM supply.public_listings WHERE id=$1`, [R])).rows[0].n, 0);
      assert.equal((await h.call('POST', `/admin/listing-reports/${report}/decision`, { decision: 'dismissed', note: 'second try here' }, admin.accessToken)).status, 409);
      const audit = (await h.pool.query(`SELECT action, metadata FROM governance.audit_events WHERE subject_id=$1 AND action IN ('listing.withdrawn','listing_report.decided') ORDER BY id`, [R])).rows;
      assert.deepEqual(audit.map((a: any) => a.action).sort(), ['listing.withdrawn', 'listing_report.decided']);
      assert.ok(!JSON.stringify(audit).includes('another property'), 'the note is not copied into the audit record');
      const mineAfter = (await h.call('GET', '/me/enquiries', undefined, tenant.accessToken)).body.reports.find((x: any) => x.id === report);
      assert.equal(mineAfter.status, 'upheld');
      assert.equal((await rep(tenant2.accessToken, { listingId: R, reason: 'wrong_price' })).status, 404, 'a withdrawn listing can no longer be reported');
    });

    await ctx.test('dismissing leaves the listing as it was', async () => {
      const r = await rep(tenant.accessToken, { listingId: W, reason: 'wrong_price', note: 'Seems high' }); assert.equal(r.status, 201);
      assert.equal((await h.call('POST', `/admin/listing-reports/${r.body.id}/decision`, { decision: 'dismissed', note: 'Price matches the confirmed costs' }, admin.accessToken)).status, 201);
      assert.equal((await h.pool.query(`SELECT status FROM supply.listings WHERE id=$1`, [W])).rows[0].status, 'published');
      assert.equal((await rep(tenant.accessToken, { listingId: W, reason: 'wrong_price' })).status, 201, 'a new report is possible after the first was decided');
    });

    await ctx.test('"My data" export includes the person\'s enquiries and reports', async () => {
      const ex = (await h.call('GET', '/me/data-export', undefined, tenant.accessToken)).body;
      assert.ok(ex.homeEnquiries.some((e: any) => e.id === first && e.sharedPhoneNumber === false && /Saturday/.test(e.managerReply)));
      assert.ok(ex.listingReports.some((r: any) => r.id === report && r.status === 'upheld'));
    });
  } finally {
    for (const [k, v] of [['TENANT_CONTACT_ENABLED', saved.c], ['ENQUIRY_MAX_PER_DAY', saved.e]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v);
    await h.close();
  }
});
