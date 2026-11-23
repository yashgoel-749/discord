BEGIN;
CREATE TABLE IF NOT EXISTS api_request_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count > 0)
);
CREATE INDEX IF NOT EXISTS api_request_limits_expiry_idx ON api_request_limits(window_start);
COMMIT;
