CREATE TABLE favorites (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id bigint NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, book_id)
);

CREATE INDEX idx_favorites_book_id ON favorites (book_id);
