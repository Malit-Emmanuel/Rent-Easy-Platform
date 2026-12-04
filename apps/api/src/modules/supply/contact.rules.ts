// Pure rules for tenant enquiries and listing reports (S22b). No database here, so they can be tested alone.

/** The switch. Tenant contact and reports stay closed (404, as if absent) until TENANT_CONTACT_ENABLED=true is set on purpose, after the lawyer has cleared it. */
export const tenantContactOpen = () => process.env.TENANT_CONTACT_ENABLED === 'true';

export const MESSAGE_MAX = 500;
export const NOTE_MAX = 500;
export const ENQUIRY_STATUSES = ['new', 'seen', 'replied', 'closed'] as const;
export const REPORT_REASONS = ['wrong_price', 'wrong_details', 'already_let', 'fake_or_scam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_STATUSES = ['open', 'upheld', 'dismissed'] as const;

/** A person may start this many enquiries, and file this many reports, in any 24 hours. Read on each call so a change of setting needs no code change. */
export const dailyEnquiryMax = () => Number(process.env.ENQUIRY_MAX_PER_DAY ?? 10) || 10;
export const dailyReportMax = () => Number(process.env.REPORT_MAX_PER_DAY ?? 10) || 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const obj = (b: unknown): b is Record<string, unknown> => !!b && typeof b === 'object' && !Array.isArray(b);
/** Text from a person: trimmed, control characters other than a newline removed. */
export const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

export function checkEnquiry(b: unknown): { errors: string[]; value: { listingId: string; message: string; sharePhone: boolean } } {
  const errors: string[] = []; const o = obj(b) ? b : {};
  const listingId = typeof o.listingId === 'string' && UUID.test(o.listingId) ? o.listingId : (errors.push('listingId must be an id'), '');
  const message = typeof o.message === 'string' ? clean(o.message) : '';
  if (!message) errors.push('message is required'); else if (message.length > MESSAGE_MAX) errors.push(`message must be at most ${MESSAGE_MAX} characters`);
  // The phone is shared only on a clear yes. A missing or non-boolean answer is refused, never taken as consent.
  if (typeof o.sharePhone !== 'boolean') errors.push('sharePhone must be true or false');
  return { errors, value: { listingId, message, sharePhone: o.sharePhone === true } };
}

export function checkReport(b: unknown): { errors: string[]; value: { listingId: string; reason: ReportReason; note: string | null } } {
  const errors: string[] = []; const o = obj(b) ? b : {};
  const listingId = typeof o.listingId === 'string' && UUID.test(o.listingId) ? o.listingId : (errors.push('listingId must be an id'), '');
  const reason = (REPORT_REASONS as readonly string[]).includes(o.reason as string) ? (o.reason as ReportReason) : (errors.push(`reason must be one of ${REPORT_REASONS.join(', ')}`), 'other' as ReportReason);
  let note: string | null = null;
  if (o.note !== undefined && o.note !== null) {
    if (typeof o.note !== 'string') errors.push('note must be text'); else { note = clean(o.note) || null; if (note && note.length > NOTE_MAX) errors.push(`note must be at most ${NOTE_MAX} characters`); }
  }
  if (reason === 'other' && !note) errors.push('note is required when the reason is other');
  return { errors, value: { listingId, reason, note } };
}

/** A manager's answer to an enquiry. */
export function checkReply(b: unknown): { errors: string[]; value: string } {
  const text = obj(b) && typeof b.reply === 'string' ? clean(b.reply) : '';
  const errors: string[] = [];
  if (!text) errors.push('reply is required'); else if (text.length > MESSAGE_MAX) errors.push(`reply must be at most ${MESSAGE_MAX} characters`);
  return { errors, value: text };
}

export interface ReportDecision { decision: 'upheld' | 'dismissed'; withdrawListing: boolean; note: string }
/** A person decides a report. Withdrawing the listing is a separate, deliberate choice, possible only when the report is upheld. A note is always needed. */
export function checkDecision(b: unknown): { errors: string[]; value: ReportDecision } {
  const o = obj(b) ? b : {}; const errors: string[] = [];
  const decision = o.decision === 'upheld' || o.decision === 'dismissed' ? o.decision : (errors.push('decision must be upheld or dismissed'), 'dismissed' as const);
  const withdrawListing = o.withdrawListing === true;
  if (o.withdrawListing !== undefined && typeof o.withdrawListing !== 'boolean') errors.push('withdrawListing must be true or false');
  if (withdrawListing && decision !== 'upheld') errors.push('a listing can be withdrawn only when the report is upheld');
  const note = typeof o.note === 'string' ? clean(o.note) : '';
  if (note.length < 5) errors.push('note is required (at least 5 characters)'); else if (note.length > NOTE_MAX) errors.push(`note must be at most ${NOTE_MAX} characters`);
  return { errors, value: { decision, withdrawListing, note } };
}

/** What the manager's inbox shows of the tenant. The phone number only when this enquiry said yes; the name is whatever the person gave, or nothing. */
export function tenantView(r: { fullName: string | null; phone: string; sharePhone: boolean }) {
  const first = r.fullName ? clean(r.fullName).split(/\s+/)[0] : '';
  return { name: first || null, phone: r.sharePhone ? r.phone : null };
}
