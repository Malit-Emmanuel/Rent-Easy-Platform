import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp } from '../../test-utils/http';

const t = process.env.DATABASE_URL ? test : test.skip;

// S22: what the advocates' advisory (21 Nov 2026) asked for that the database and API must offer.
t('advisory alignment: new proof types, the privacy reason, and the written retention schedule', async (ctx) => {
  const h = await bootApp();
  try {
    const u = await h.login();
    await ctx.test('managers can choose the official land search and the signed owner letter as document types', async () => {
      const r = await h.call('GET', '/document-types', undefined, u.accessToken);
      assert.equal(r.status, 200);
      const codes = r.body.map((x: any) => x.code);
      for (const c of ['title_deed', 'lease_agreement', 'management_authorisation', 'ardhisasa_search', 'owner_authority_letter']) assert.ok(codes.includes(c), c);
    });
    await ctx.test('the bystander-or-plate reason exists and is a T2 reason', async () => {
      const { T2_REASON_CODES } = await import('./t2.rules');
      assert.ok((T2_REASON_CODES as readonly string[]).includes('t2_bystander_or_plate'));
      assert.equal((await h.pool.query(`SELECT count(*)::int n FROM verification.reason_codes WHERE code='t2_bystander_or_plate'`)).rows[0].n, 1);
    });
    await ctx.test('the retention schedule holds the advisory periods and says which are not yet automated', async () => {
      const rows = (await h.pool.query(`SELECT data_class, keep_for, enforced_by FROM governance.retention_schedule`)).rows;
      const by = Object.fromEntries(rows.map((r: any) => [r.data_class, r]));
      assert.equal(by.raw_property_video.keep_for, '90 days after the final decision'); assert.equal(by.raw_property_video.enforced_by, 'automated');
      assert.equal(by.gps_readings_and_video_hashes.keep_for, '3 years'); assert.equal(by.decisions_and_property_documents.keep_for, '6 years'); assert.equal(by.pseudonymised_audit_logs.keep_for, '7 years');
      assert.equal(by.bystander_or_plate_video.enforced_by, 'automated');
      assert.equal(by.decisions_and_property_documents.enforced_by, 'not_yet_automated');
    });
  } finally { await h.close(); }
});
