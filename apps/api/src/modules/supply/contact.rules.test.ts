import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDecision, checkEnquiry, checkReply, checkReport, clean, tenantContactOpen, tenantView } from './contact.rules';

const id = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';

test('the switch is off unless set to exactly "true"', () => {
  const saved = process.env.TENANT_CONTACT_ENABLED;
  try {
    delete process.env.TENANT_CONTACT_ENABLED; assert.equal(tenantContactOpen(), false);
    for (const v of ['1', 'TRUE', 'yes', '']) { process.env.TENANT_CONTACT_ENABLED = v; assert.equal(tenantContactOpen(), false, v); }
    process.env.TENANT_CONTACT_ENABLED = 'true'; assert.equal(tenantContactOpen(), true);
  } finally { saved === undefined ? delete process.env.TENANT_CONTACT_ENABLED : (process.env.TENANT_CONTACT_ENABLED = saved); }
});

test('an enquiry needs a listing id, a message of 1 to 500 characters and an explicit yes or no on sharing the phone', () => {
  assert.deepEqual(checkEnquiry({ listingId: id, message: '  Is it still free?  ', sharePhone: false }), { errors: [], value: { listingId: id, message: 'Is it still free?', sharePhone: false } });
  assert.equal(checkEnquiry({ listingId: id, message: 'x'.repeat(500), sharePhone: true }).errors.length, 0);
  for (const bad of [null, [], {}, { listingId: 'nope', message: 'hi', sharePhone: true }, { listingId: id, message: '   ', sharePhone: true }, { listingId: id, message: 'x'.repeat(501), sharePhone: true }, { listingId: id, message: 5, sharePhone: true }])
    assert.ok(checkEnquiry(bad).errors.length > 0, JSON.stringify(bad));
});

test('sharing the phone is never assumed: a missing or non-boolean answer is refused', () => {
  for (const v of [undefined, null, 'true', 1, 'yes']) assert.ok(checkEnquiry({ listingId: id, message: 'hi', sharePhone: v }).errors.some((e) => /sharePhone/.test(e)), String(v));
  assert.equal(checkEnquiry({ listingId: id, message: 'hi', sharePhone: true }).value.sharePhone, true);
});

test('text is cleaned of control characters but keeps new lines', () => {
  assert.equal(clean('a\u0000b\u0007c\nd '), 'abc\nd');
});

test('a report needs one of the listed reasons; "other" needs a note; notes are capped at 500', () => {
  assert.deepEqual(checkReport({ listingId: id, reason: 'fake_or_scam' }).value, { listingId: id, reason: 'fake_or_scam', note: null });
  assert.equal(checkReport({ listingId: id, reason: 'other' }).errors.length, 1);
  assert.equal(checkReport({ listingId: id, reason: 'other', note: 'Photos are of another house' }).errors.length, 0);
  assert.ok(checkReport({ listingId: id, reason: 'wrong_price', note: 'x'.repeat(501) }).errors.length > 0);
  for (const bad of [{ listingId: id, reason: 'spam' }, { listingId: id }, { reason: 'wrong_price' }, { listingId: id, reason: 'wrong_price', note: 4 }]) assert.ok(checkReport(bad).errors.length > 0, JSON.stringify(bad));
});

test('a reply is required text up to 500 characters', () => {
  assert.equal(checkReply({ reply: ' Yes, come on Saturday. ' }).value, 'Yes, come on Saturday.');
  for (const bad of [{}, { reply: '  ' }, { reply: 'x'.repeat(501) }, null]) assert.ok(checkReply(bad).errors.length > 0);
});

test('a decision needs a note; withdrawing the listing is possible only when the report is upheld', () => {
  assert.deepEqual(checkDecision({ decision: 'upheld', withdrawListing: true, note: 'Photos belong to another house' }), { errors: [], value: { decision: 'upheld', withdrawListing: true, note: 'Photos belong to another house' } });
  assert.equal(checkDecision({ decision: 'dismissed', note: 'Price matches the confirmed costs' }).value.withdrawListing, false);
  assert.ok(checkDecision({ decision: 'dismissed', withdrawListing: true, note: 'not allowed' }).errors.some((e) => /withdrawn only when/.test(e)));
  assert.ok(checkDecision({ decision: 'upheld', note: 'no' }).errors.length > 0, 'a note of fewer than 5 characters');
  assert.ok(checkDecision({ decision: 'maybe', note: 'long enough' }).errors.length > 0);
  assert.ok(checkDecision({ decision: 'upheld', withdrawListing: 'yes', note: 'long enough' }).errors.length > 0);
});

test('the manager sees a first name and a phone number only if this enquiry said yes', () => {
  assert.deepEqual(tenantView({ fullName: 'Amina Wanjiru', phone: '+254712345678', sharePhone: false }), { name: 'Amina', phone: null });
  assert.deepEqual(tenantView({ fullName: 'Amina Wanjiru', phone: '+254712345678', sharePhone: true }), { name: 'Amina', phone: '+254712345678' });
  assert.deepEqual(tenantView({ fullName: null, phone: '+254712345678', sharePhone: false }), { name: null, phone: null });
});
