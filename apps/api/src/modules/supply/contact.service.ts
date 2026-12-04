import { ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { AuditService, PG_POOL } from '../audit/audit.service';
import { dailyEnquiryMax, dailyReportMax, ReportDecision, ReportReason, tenantView } from './contact.rules';

// Where an enquiry or a report points. Only a listing the public can see right now may be contacted or reported (the same view search uses).
const VISIBLE = `SELECT l.id, p.org_id AS "orgId" FROM supply.public_listings v
                   JOIN supply.listings l ON l.id = v.id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id
                  WHERE v.id = $1`;

const WHERE_HOME = `FROM supply.listings l JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id LEFT JOIN supply.nodes n ON n.id = p.node_id`;
const HOME_COLS = `l.id AS "listingId", p.name AS "propertyName", u.label AS "unitLabel", u.bedrooms, n.name AS area`;

/** Tenant enquiries and listing reports. Nothing here sends a message outside the app. */
@Injectable()
export class ContactService {
  constructor(@Inject(PG_POOL) private pool: Pool, @Inject(AuditService) private audit: AuditService) {}

  private async visibleListing(listingId: string, userId: string) {
    const l = (await this.pool.query(VISIBLE, [listingId])).rows[0];
    if (!l) throw new NotFoundException('This home is no longer listed');
    const own = await this.pool.query(`SELECT 1 FROM identity.memberships WHERE user_id = $1 AND org_id = $2 LIMIT 1`, [userId, l.orgId]);
    if (own.rowCount) throw new ForbiddenException('You cannot contact or report your own organisation\'s listing');
    return l as { id: string; orgId: string };
  }

  // ---------- the tenant ----------

  async createEnquiry(userId: string, i: { listingId: string; message: string; sharePhone: boolean }) {
    await this.visibleListing(i.listingId, userId);
    const n = (await this.pool.query(`SELECT count(*)::int n FROM supply.enquiries WHERE user_id = $1 AND created_at > now() - interval '24 hours'`, [userId])).rows[0].n;
    if (n >= dailyEnquiryMax()) throw new HttpException('You have sent several enquiries today. Please try again tomorrow.', 429);
    try {
      const r = await this.pool.query(
        `INSERT INTO supply.enquiries (listing_id, user_id, message, share_phone) VALUES ($1,$2,$3,$4) RETURNING id, status, created_at AS "createdAt"`,
        [i.listingId, userId, i.message, i.sharePhone]);
      // The record holds no message text and no phone number.
      await this.audit.record({ actorId: userId, action: 'enquiry.created', subjectType: 'listing', subjectId: i.listingId, metadata: { enquiryId: r.rows[0].id, sharePhone: i.sharePhone } });
      return r.rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('You already have an open enquiry about this home. Wait for the manager\'s answer.');
      throw e;
    }
  }

  async createReport(userId: string, i: { listingId: string; reason: ReportReason; note: string | null }) {
    await this.visibleListing(i.listingId, userId);
    const n = (await this.pool.query(`SELECT count(*)::int n FROM supply.listing_reports WHERE reporter_id = $1 AND created_at > now() - interval '24 hours'`, [userId])).rows[0].n;
    if (n >= dailyReportMax()) throw new HttpException('You have sent several reports today. Please try again tomorrow.', 429);
    try {
      const r = await this.pool.query(
        `INSERT INTO supply.listing_reports (listing_id, reporter_id, reason, note) VALUES ($1,$2,$3,$4) RETURNING id, status, created_at AS "createdAt"`,
        [i.listingId, userId, i.reason, i.note]);
      await this.audit.record({ actorId: userId, action: 'listing_report.created', subjectType: 'listing', subjectId: i.listingId, metadata: { reportId: r.rows[0].id, reason: i.reason } });
      return r.rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('You have already reported this home. A person will look at it.');
      throw e;
    }
  }

  /** A person's own enquiries (with the manager's answers) and reports. Always readable, even while sending is switched off: it is their own data. */
  async mine(userId: string) {
    const enquiries = (await this.pool.query(
      `SELECT e.id, ${HOME_COLS}, e.message, e.share_phone AS "sharePhone", e.status, e.reply, e.created_at AS "createdAt", e.replied_at AS "repliedAt",
              EXISTS (SELECT 1 FROM supply.public_listings v WHERE v.id = e.listing_id) AS "stillListed"
         FROM supply.enquiries e JOIN supply.listings l ON l.id = e.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id LEFT JOIN supply.nodes n ON n.id = p.node_id
        WHERE e.user_id = $1 ORDER BY e.created_at DESC LIMIT 100`, [userId])).rows;
    const reports = (await this.pool.query(
      `SELECT r.id, ${HOME_COLS}, r.reason, r.note, r.status, r.created_at AS "createdAt", r.decided_at AS "decidedAt"
         FROM supply.listing_reports r JOIN supply.listings l ON l.id = r.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id LEFT JOIN supply.nodes n ON n.id = p.node_id
        WHERE r.reporter_id = $1 ORDER BY r.created_at DESC LIMIT 100`, [userId])).rows;
    return { enquiries, reports };
  }

  // ---------- the manager's side (locked to the organisation in the URL) ----------

  async inbox(orgId: string, status: string | undefined, limit: number) {
    const vals: unknown[] = [orgId]; let where = 'p.org_id = $1';
    if (status) { vals.push(status); where += ` AND e.status = $${vals.length}`; }
    vals.push(limit);
    const rows = (await this.pool.query(
      `SELECT e.id, ${HOME_COLS}, e.message, e.share_phone AS "sharePhone", e.status, e.reply, e.created_at AS "createdAt", e.seen_at AS "seenAt", e.replied_at AS "repliedAt",
              u2.full_name AS "fullName", u2.phone
         FROM supply.enquiries e JOIN identity.users u2 ON u2.id = e.user_id
         JOIN supply.listings l ON l.id = e.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id LEFT JOIN supply.nodes n ON n.id = p.node_id
        WHERE ${where} ORDER BY (e.status = 'new') DESC, e.created_at DESC LIMIT $${vals.length}`, vals)).rows;
    const newCount = (await this.pool.query(
      `SELECT count(*)::int n FROM supply.enquiries e JOIN supply.listings l ON l.id = e.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id
        WHERE p.org_id = $1 AND e.status = 'new'`, [orgId])).rows[0].n;
    return { newCount, items: rows.map(({ fullName, phone, sharePhone, ...r }) => ({ ...r, sharePhone, tenant: tenantView({ fullName, phone, sharePhone }) })) };
  }

  private static MOVES: Record<string, string[]> = { seen: ['new'], reply: ['new', 'seen'], close: ['new', 'seen', 'replied'] };

  /** Mark seen, answer, or close. The answer is shown to the tenant in the app only. */
  async act(orgId: string, id: string, actorId: string, action: 'seen' | 'reply' | 'close', reply?: string) {
    const cur = (await this.pool.query(
      `SELECT e.status, e.listing_id AS "listingId" FROM supply.enquiries e JOIN supply.listings l ON l.id = e.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id
        WHERE e.id = $1 AND p.org_id = $2`, [id, orgId])).rows[0];
    if (!cur) throw new NotFoundException('Enquiry not found');
    if (!ContactService.MOVES[action].includes(cur.status)) throw new ConflictException(`This enquiry is ${cur.status}, so it cannot be ${action === 'seen' ? 'marked seen' : action === 'reply' ? 'answered' : 'closed'}`);
    const sql = action === 'seen' ? `UPDATE supply.enquiries SET status='seen', seen_at=now() WHERE id=$1`
      : action === 'reply' ? `UPDATE supply.enquiries SET status='replied', reply=$2, replied_at=now(), seen_at=COALESCE(seen_at, now()) WHERE id=$1`
      : `UPDATE supply.enquiries SET status='closed', closed_at=now() WHERE id=$1`;
    await this.pool.query(sql, action === 'reply' ? [id, reply] : [id]);
    await this.audit.record({ actorId, action: `enquiry.${action === 'seen' ? 'seen' : action === 'reply' ? 'replied' : 'closed'}`, subjectType: 'listing', subjectId: cur.listingId, metadata: { orgId, enquiryId: id } });
    return { id, status: action === 'seen' ? 'seen' : action === 'reply' ? 'replied' : 'closed' };
  }

  /** Reports against the organisation's listings. The reporter is never shown to the manager. */
  async reportsAgainst(orgId: string, limit: number) {
    return (await this.pool.query(
      `SELECT r.id, ${HOME_COLS}, r.reason, r.note, r.status, r.outcome_note AS "outcomeNote", r.withdrew_listing AS "withdrewListing", r.created_at AS "createdAt", r.decided_at AS "decidedAt"
         FROM supply.listing_reports r JOIN supply.listings l ON l.id = r.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id LEFT JOIN supply.nodes n ON n.id = p.node_id
        WHERE p.org_id = $1 ORDER BY (r.status = 'open') DESC, r.created_at DESC LIMIT $2`, [orgId, limit])).rows;
  }

  // ---------- the platform administrator ----------

  /** The queue. Open reports first, those with the most open "fake or scam" reports on the same listing at the top. Nothing is ever hidden or withdrawn automatically. */
  async queue(adminId: string, status: string | undefined, limit: number) {
    const rows = (await this.pool.query(
      `SELECT r.id, ${HOME_COLS}, l.status AS "listingStatus", o.name AS "organisation", r.reason, r.note, r.status, r.created_at AS "createdAt", r.decided_at AS "decidedAt",
              r.outcome_note AS "outcomeNote", r.withdrew_listing AS "withdrewListing",
              (SELECT count(*)::int FROM supply.listing_reports x WHERE x.listing_id = r.listing_id AND x.status = 'open') AS "openOnListing",
              (SELECT count(*)::int FROM supply.listing_reports x WHERE x.listing_id = r.listing_id AND x.status = 'open' AND x.reason = 'fake_or_scam') AS "fakeOpenOnListing",
              (SELECT count(*)::int FROM supply.listing_reports x WHERE x.reporter_id = r.reporter_id) AS "reporterTotal",
              (SELECT count(*)::int FROM supply.listing_reports x WHERE x.reporter_id = r.reporter_id AND x.status = 'dismissed') AS "reporterDismissed",
              (r.reporter_id = $3) AS "isYours"
         FROM supply.listing_reports r JOIN supply.listings l ON l.id = r.listing_id JOIN supply.units u ON u.id = l.unit_id JOIN supply.properties p ON p.id = u.property_id
         JOIN identity.organizations o ON o.id = p.org_id LEFT JOIN supply.nodes n ON n.id = p.node_id
        WHERE ($1::text IS NULL OR r.status = $1) ORDER BY (r.status = 'open') DESC, "fakeOpenOnListing" DESC, r.created_at LIMIT $2`, [status ?? null, limit, adminId])).rows;
    return rows;
  }

  async decide(reportId: string, adminId: string, d: ReportDecision) {
    const c = await this.pool.connect();
    let withdrew = false, listingId = '';
    try {
      await c.query('BEGIN');
      const r = (await c.query(`SELECT id, listing_id AS "listingId", reporter_id AS "reporterId", status FROM supply.listing_reports WHERE id = $1 FOR UPDATE`, [reportId])).rows[0];
      if (!r) { await c.query('ROLLBACK'); throw new NotFoundException('Report not found'); }
      if (r.status !== 'open') { await c.query('ROLLBACK'); throw new ConflictException('This report has already been decided'); }
      if (r.reporterId === adminId) { await c.query('ROLLBACK'); throw new ForbiddenException('You cannot decide a report you filed yourself'); }
      listingId = r.listingId;
      if (d.withdrawListing) {
        const w = await c.query(`UPDATE supply.listings SET status='withdrawn', updated_at=now() WHERE id=$1 AND status IN ('draft','published','stale')`, [listingId]);
        withdrew = (w.rowCount ?? 0) > 0;
      }
      await c.query(`UPDATE supply.listing_reports SET status=$2, decided_by=$3, decided_at=now(), outcome_note=$4, withdrew_listing=$5 WHERE id=$1`, [reportId, d.decision, adminId, d.note, withdrew]);
      await c.query('COMMIT');
    } catch (e) { try { await c.query('ROLLBACK'); } catch { /* already rolled back */ } throw e; } finally { c.release(); }
    if (withdrew) await this.audit.record({ actorId: adminId, action: 'listing.withdrawn', subjectType: 'listing', subjectId: listingId, metadata: { because: 'report', reportId } });
    await this.audit.record({ actorId: adminId, action: 'listing_report.decided', subjectType: 'listing', subjectId: listingId, metadata: { reportId, decision: d.decision, withdrewListing: withdrew } });
    return { id: reportId, status: d.decision, withdrewListing: withdrew };
  }
}
