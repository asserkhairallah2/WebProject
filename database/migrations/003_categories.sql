CREATE TABLE categories (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(80) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  name_ar varchar(80),
  icon varchar(30) NOT NULL DEFAULT 'book',
  description text,
  description_ar text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_categories_name_lower ON categories (lower(btrim(name)));
