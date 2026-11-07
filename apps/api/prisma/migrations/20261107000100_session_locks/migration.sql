-- Khóa lease theo buổi, thay cho pg_advisory_lock session-level.
-- expires_at tự hết hạn khi tiến trình API dừng giữa chừng.
CREATE TABLE public.session_locks (
    session_id uuid NOT NULL,
    token uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT session_locks_pkey PRIMARY KEY (session_id)
);

CREATE INDEX session_locks_expires_at_idx ON public.session_locks USING btree (expires_at);
