-- S22: alignment with the advocates' pre-launch advisory (CMC/ADV/ZH/01/2026, 21 Nov 2026). See docs/S22_Advisory_Alignment.md.

-- 1. A reviewer can reject or return a video because it shows bystanders or number plates. Such footage is deleted by the next daily run (within 24 hours).
INSERT INTO verification.reason_codes VALUES
  ('t2_bystander_or_plate','The footage shows people or vehicle number plates')
ON CONFLICT (code) DO NOTHING;

-- 2. Purge rules: the old two kinds plus 'privacy'. A privacy purge ignores any open appeal: such footage must not wait.
CREATE OR REPLACE FUNCTION verification.t2_purge_candidates(max_rows int DEFAULT 100) RETURNS TABLE (file_id uuid, storage_path text, why text) AS $$
  (SELECT f.id, f.storage_path, 'privacy'::text
     FROM supply.files f
     JOIN verification.t2_evidence e ON e.video_file_id = f.id
     JOIN verification.cases c ON c.id = e.case_id
    WHERE f.status = 'ready' AND c.reason_code = 't2_bystander_or_plate' AND c.status IN ('rejected','needs_changes')
    ORDER BY f.created_at LIMIT max_rows)
  UNION ALL
  (SELECT f.id, f.storage_path, 'retention'::text
     FROM supply.files f
     JOIN verification.t2_evidence e ON e.video_file_id = f.id
     JOIN verification.cases c ON c.id = e.case_id
    WHERE f.status = 'ready' AND c.decided_at IS NOT NULL AND c.decided_at <= now() - verification.t2_video_retention()
      AND NOT EXISTS (SELECT 1 FROM verification.cases a WHERE a.appeal_of = c.id AND a.status IN ('submitted','in_review','needs_changes'))
    ORDER BY c.decided_at LIMIT max_rows)
  UNION ALL
  (SELECT f.id, f.storage_path, 'unsubmitted'::text
     FROM supply.files f
     JOIN verification.t2_takes t ON t.file_id = f.id
     JOIN verification.t2_challenges ch ON ch.id = t.challenge_id
    WHERE f.status IN ('ready','pending') AND ch.expires_at <= now() - interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM verification.t2_evidence e WHERE e.video_file_id = f.id)
    ORDER BY ch.expires_at LIMIT max_rows)
$$ LANGUAGE sql STABLE SET search_path = pg_catalog, public;

-- 2b. The evidence freeze must not stop a privacy purge: footage a reviewer flagged for people or number plates may be removed at once.
CREATE OR REPLACE FUNCTION supply.files_frozen_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.status IN ('deleted','rejected') AND OLD.status NOT IN ('deleted','rejected') THEN
    IF EXISTS (SELECT 1 FROM verification.case_files cf JOIN verification.cases c ON c.id = cf.case_id
                WHERE cf.file_id = OLD.id AND c.status IN ('submitted','in_review','needs_changes','approved')) THEN
      RAISE EXCEPTION 'this document is evidence in a verification case and cannot be removed';
    END IF;
    IF EXISTS (SELECT 1 FROM verification.t2_evidence e JOIN verification.cases c ON c.id = e.case_id
                WHERE e.video_file_id = OLD.id AND (c.decided_at IS NULL OR c.decided_at > now() - verification.t2_video_retention())
                  AND NOT (c.reason_code = 't2_bystander_or_plate' AND c.status IN ('rejected','needs_changes'))) THEN
      RAISE EXCEPTION 'this video is evidence in a verification case and cannot be removed yet';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path = pg_catalog, public;

-- 3. Official search and signed owner letter are proof types the advisory asks for. Added as uploadable types now; making them mandatory is a separate decision.
INSERT INTO supply.document_types VALUES
  ('ardhisasa_search','Official land search (Ardhisasa)'),
  ('owner_authority_letter','Signed letter of authority from the owner')
ON CONFLICT (code) DO NOTHING;

-- 4. Reviewers are paid a flat fee per case decided, never per approval. The cost report can use that fee instead of an hourly rate.
ALTER TABLE verification.cost_inputs DROP CONSTRAINT cost_inputs_kind_check;
ALTER TABLE verification.cost_inputs ADD CONSTRAINT cost_inputs_kind_check
  CHECK (kind IN ('reviewer_rate_per_hour','reviewer_fee_per_case','identity_check_fees','field_visits','other'));

-- 5. Retention schedule from the advisory: one readable place. Where code enforces a period it says so; "not yet automated" rows are tracked, not forgotten.
CREATE TABLE governance.retention_schedule (
  data_class text PRIMARY KEY,
  keep_for text NOT NULL,
  enforced_by text NOT NULL CHECK (enforced_by IN ('automated','not_yet_automated')),
  basis text NOT NULL
);
INSERT INTO governance.retention_schedule VALUES
  ('bystander_or_plate_video','24 hours after the reviewer flags it','automated','Advisory 21 Nov 2026'),
  ('raw_property_video','90 days after the final decision','automated','Advisory 21 Nov 2026'),
  ('unsubmitted_recording','24 hours after the challenge ends','automated','Design decision'),
  ('gps_readings_and_video_hashes','3 years','not_yet_automated','Advisory 21 Nov 2026'),
  ('decisions_and_property_documents','6 years','not_yet_automated','Advisory 21 Nov 2026'),
  ('pseudonymised_audit_logs','7 years','not_yet_automated','Advisory 21 Nov 2026');
ALTER TABLE governance.retention_schedule ENABLE ROW LEVEL SECURITY;
