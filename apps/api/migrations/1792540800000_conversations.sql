-- Up Migration
CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX conversations_owner_idx ON conversations(user_id, created_at DESC, id);

CREATE TABLE conversation_turns (
  session_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  turn_id uuid NOT NULL,
  position bigint GENERATED ALWAYS AS IDENTITY,
  input text NOT NULL CHECK (char_length(input) BETWEEN 1 AND 2000 AND input = btrim(input)),
  status text NOT NULL CHECK (status IN ('replied', 'failed')),
  answer text,
  PRIMARY KEY (session_id, turn_id),
  CHECK ((status = 'replied' AND answer IS NOT NULL AND char_length(answer) BETWEEN 1 AND 2000) OR
         (status = 'failed' AND answer IS NULL))
);

-- Down Migration
DROP TABLE conversation_turns;
DROP TABLE conversations;
