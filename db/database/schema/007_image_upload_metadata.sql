-- New uploads have durable metadata. Existing CSV/archive rows remain valid.
SET search_path=agro,pg_catalog;
ALTER TABLE image_records
 ADD COLUMN original_name text,
 ADD COLUMN size_bytes bigint,
 ADD COLUMN content_type text,
 ADD COLUMN sha256 text,
 ADD COLUMN uploaded_at timestamptz;

ALTER TABLE image_records ADD CONSTRAINT image_upload_metadata_complete CHECK (
 (original_name IS NULL AND size_bytes IS NULL AND content_type IS NULL AND sha256 IS NULL AND uploaded_at IS NULL)
 OR
 (original_name IS NOT NULL AND size_bytes IS NOT NULL AND content_type IS NOT NULL
  AND sha256 IS NOT NULL AND uploaded_at IS NOT NULL
  AND length(original_name) BETWEEN 1 AND 255
  AND original_name !~ '[\\/]'
  AND size_bytes BETWEEN 1 AND 26214400
  AND content_type IN ('image/jpeg', 'image/png', 'image/tiff')
  AND sha256 ~ '^[0-9a-f]{64}$'
  AND file_path ~ '^uploads/[0-9]+/[0-9a-f]{64}\.(jpg|png|tif)$')
);

COMMENT ON COLUMN image_records.original_name IS 'Original basename for API uploads; NULL on legacy/archive rows';
COMMENT ON COLUMN image_records.uploaded_at IS 'UTC-aware upload instant; NULL on legacy/archive rows';
