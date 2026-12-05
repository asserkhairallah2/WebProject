CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type varchar(40) NOT NULL CHECK (
    type IN (
      'request_approved',
      'request_rejected',
      'request_expired',
      'request_cancelled',
      'book_picked_up',
      'due_soon',
      'overdue',
      'return_confirmed'
    )
  ),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);
