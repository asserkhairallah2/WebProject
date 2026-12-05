CREATE TABLE settings (
  key varchar(60) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by bigint REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
