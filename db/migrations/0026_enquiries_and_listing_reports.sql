-- S22b: a signed-in tenant can send one enquiry about a visible listing and can report a wrong or fake listing.
-- Nothing here sends a WhatsApp or SMS message: the manager reads the enquiry in the app, and a person decides every report.
-- Both features are behind TENANT_CONTACT_ENABLED (off). See docs/S22b_Tenant_Contact_and_Reports.md.

CREATE TABLE supply.enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES supply.listings(id),
  user_id uuid NOT NULL REFERENCES identity.users(id),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 500),
  share_phone boolean NOT NULL,                                   -- the tenant's own choice, made per enquiry; never assumed
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','seen','replied','closed')),
  reply text CHECK (reply IS NULL OR char_length(btrim(reply)) BETWEEN 1 AND 500),
  seen_at timestamptz, replied_at timestamptz, closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT enquiries_reply_has_time CHECK (reply IS NULL OR replied_at IS NOT NULL)
);
-- One open enquiry per person per listing: asking again before an answer is not a second message.
CREATE UNIQUE INDEX enquiries_one_open_uq ON supply.enquiries (listing_id, user_id) WHERE status IN ('new','seen');
CREATE INDEX enquiries_listing_idx ON supply.enquiries (listing_id, created_at DESC);
CREATE INDEX enquiries_user_idx ON supply.enquiries (user_id, created_at DESC);
ALTER TABLE supply.enquiries ENABLE ROW LEVEL SECURITY;

CREATE TABLE supply.listing_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES supply.listings(id),
  reporter_id uuid NOT NULL REFERENCES identity.users(id),
  reason text NOT NULL CHECK (reason IN ('wrong_price','wrong_details','already_let','fake_or_scam','other')),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  decided_by uuid REFERENCES identity.users(id),
  decided_at timestamptz,
  outcome_note text CHECK (outcome_note IS NULL OR char_length(outcome_note) <= 500),
  withdrew_listing boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT listing_reports_other_needs_note CHECK (reason <> 'other' OR (note IS NOT NULL AND char_length(btrim(note)) > 0)),
  CONSTRAINT listing_reports_decided_together CHECK ((status = 'open') = (decided_at IS NULL AND decided_by IS NULL)),
  CONSTRAINT listing_reports_withdrawal_only_if_upheld CHECK (NOT withdrew_listing OR status = 'upheld')
);
CREATE UNIQUE INDEX listing_reports_one_open_uq ON supply.listing_reports (listing_id, reporter_id) WHERE status = 'open';
CREATE INDEX listing_reports_listing_idx ON supply.listing_reports (listing_id, status);
CREATE INDEX listing_reports_reporter_idx ON supply.listing_reports (reporter_id, created_at DESC);
CREATE INDEX listing_reports_decider_idx ON supply.listing_reports (decided_by) WHERE decided_by IS NOT NULL;
ALTER TABLE supply.listing_reports ENABLE ROW LEVEL SECURITY;

-- How long these are kept is a question for counsel (questions 11 and 15 of the founder's letter). Recorded, not invented.
INSERT INTO governance.retention_schedule VALUES
  ('tenant_enquiries_and_listing_reports','To be advised by counsel','not_yet_automated','Open question to advocates, Dec 2026');
