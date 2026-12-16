-- Archiving a document instead of deleting it.
--
-- The schema is append-only on purpose: document_versions and document_files
-- are history, and the triggers refuse UPDATE and DELETE on them. So a
-- "deleted" document is only marked, never removed. It leaves the case's list
-- and the search, the document page still opens with a «محذوف» banner, and the
-- owner can put it back from الإدارة ← المحذوف.
--
-- Safe to run more than once, and safe on the live database: it only adds what
-- is missing. Do NOT run db:apply for this (that script rebuilds every table).

ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at timestamp;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_by integer;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_documents_deleted_by'
    ) THEN
        ALTER TABLE documents
            ADD CONSTRAINT fk_documents_deleted_by
            FOREIGN KEY (deleted_by) REFERENCES users (id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_documents_live ON documents (case_id, title) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_documents_deleted ON documents (deleted_at) WHERE deleted_at IS NOT NULL;
