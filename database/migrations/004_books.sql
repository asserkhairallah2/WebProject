CREATE TABLE books (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title varchar(255) NOT NULL CHECK (char_length(btrim(title)) >= 1),
  author varchar(255) NOT NULL CHECK (char_length(btrim(author)) >= 1),
  category_id bigint NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  isbn varchar(20),
  description text,
  cover_url varchar(255),
  publisher varchar(150),
  publish_year smallint CHECK (publish_year IS NULL OR (publish_year >= 500 AND publish_year <= 2100)),
  pages integer CHECK (pages IS NULL OR pages > 0),
  language varchar(30) NOT NULL DEFAULT 'en',
  shelf_location varchar(50),
  total_copies integer NOT NULL CHECK (total_copies >= 0),
  available_copies integer NOT NULL CHECK (available_copies >= 0 AND available_copies <= total_copies),
  is_featured boolean NOT NULL DEFAULT false,
  borrow_count integer NOT NULL DEFAULT 0 CHECK (borrow_count >= 0),
  search_text text GENERATED ALWAYS AS (
    normalize_text(coalesce(title, '') || ' ' || coalesce(author, '') || ' ' || coalesce(isbn, ''))
  ) STORED,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_books_search_trgm ON books USING GIN (search_text gin_trgm_ops);
CREATE INDEX idx_books_category_active ON books (category_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_books_created_active ON books (created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_books_popular_active ON books (borrow_count DESC, id ASC) WHERE deleted_at IS NULL;
CREATE INDEX idx_books_featured_active ON books (id) WHERE is_featured = true AND deleted_at IS NULL;
CREATE UNIQUE INDEX idx_books_isbn_active ON books (isbn)
  WHERE isbn IS NOT NULL AND btrim(isbn) <> '' AND deleted_at IS NULL;
