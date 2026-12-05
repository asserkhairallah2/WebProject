CREATE TABLE borrowings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  book_id bigint NOT NULL REFERENCES books(id) ON DELETE RESTRICT,
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK (
    status IN (
      'pending',
      'approved',
      'borrowed',
      'overdue',
      'return_requested',
      'returned',
      'rejected',
      'cancelled',
      'expired'
    )
  ),
  duration_days smallint NOT NULL CHECK (duration_days BETWEEN 1 AND 60),
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  pickup_deadline timestamptz,
  picked_up_at timestamptz,
  due_date timestamptz,
  reminder_sent_at timestamptz,
  return_requested_at timestamptz,
  returned_at timestamptz,
  closed_at timestamptz,
  handled_by bigint REFERENCES users(id) ON DELETE SET NULL,
  admin_note text,
  cancel_reason varchar(30) CHECK (
    cancel_reason IS NULL OR cancel_reason IN ('user_cancelled', 'account_disabled', 'book_deleted')
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_borrowings_unique_active
  ON borrowings (user_id, book_id)
  WHERE status IN ('pending', 'approved', 'borrowed', 'overdue', 'return_requested');

CREATE INDEX idx_borrowings_user_status ON borrowings (user_id, status);
CREATE INDEX idx_borrowings_status_requested ON borrowings (status, requested_at DESC);
CREATE INDEX idx_borrowings_approved_deadline ON borrowings (pickup_deadline) WHERE status = 'approved';
CREATE INDEX idx_borrowings_due_active ON borrowings (due_date)
  WHERE status IN ('borrowed', 'overdue', 'return_requested');
CREATE INDEX idx_borrowings_book_id ON borrowings (book_id);
