-- Baseline: schema hiện tại sau 9 migration SQL (CHAKRA-59, Giai đoạn 1).
-- Prisma không biểu diễn CHECK constraint và partial index; phần này được giữ nguyên.

CREATE TABLE public.auth_sessions (
    token_hash text NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT auth_sessions_token_hash_check CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))
);
CREATE TABLE public.conversation_turns (
    session_id uuid NOT NULL,
    turn_id uuid NOT NULL,
    "position" bigint NOT NULL,
    input text NOT NULL,
    status text NOT NULL,
    answer text,
    CONSTRAINT conversation_turns_answer_check CHECK ((((status = 'replied'::text) AND (answer IS NOT NULL) AND ((char_length(answer) >= 1) AND (char_length(answer) <= 2000))) OR ((status = ANY (ARRAY['failed'::text, 'unknown'::text, 'transcribed'::text])) AND (answer IS NULL)))),
    CONSTRAINT conversation_turns_input_check CHECK ((((char_length(input) >= 1) AND (char_length(input) <= 2000)) AND (input = btrim(input)))),
    CONSTRAINT conversation_turns_status_check CHECK ((status = ANY (ARRAY['replied'::text, 'failed'::text, 'unknown'::text, 'transcribed'::text])))
);
ALTER TABLE public.conversation_turns ALTER COLUMN "position" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.conversation_turns_position_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE public.conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    topic text,
    topic_title text,
    CONSTRAINT conversations_topic_check CHECK (((topic IS NULL) OR (((char_length(topic) >= 1) AND (char_length(topic) <= 64)) AND (topic = btrim(topic)) AND (topic ~ '^[a-z0-9][a-z0-9-]{0,63}$'::text)))),
    CONSTRAINT conversations_topic_title_check CHECK (((topic_title IS NULL) OR ((topic IS NOT NULL) AND ((char_length(topic_title) >= 1) AND (char_length(topic_title) <= 80)) AND (topic_title = btrim(topic_title)))))
);
CREATE TABLE public.llm_usage (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    session_id uuid NOT NULL,
    turn_id uuid NOT NULL,
    day date DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'::text))::date NOT NULL,
    reserved_tokens integer NOT NULL,
    used_tokens integer,
    CONSTRAINT llm_usage_reserved_tokens_check CHECK ((reserved_tokens > 0)),
    CONSTRAINT llm_usage_used_tokens_check CHECK ((used_tokens >= 0))
);
ALTER TABLE public.llm_usage ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.llm_usage_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);
CREATE TABLE public.stt_usage (
    session_id uuid NOT NULL,
    turn_id uuid NOT NULL,
    user_id uuid NOT NULL,
    day date DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'::text))::date NOT NULL,
    status text NOT NULL,
    bytes integer NOT NULL,
    CONSTRAINT stt_usage_bytes_check CHECK ((bytes > 0)),
    CONSTRAINT stt_usage_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'done'::text, 'failed'::text, 'unknown'::text])))
);
CREATE TABLE public.tts_usage (
    session_id uuid NOT NULL,
    turn_id uuid NOT NULL,
    user_id uuid NOT NULL,
    day date DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'::text))::date NOT NULL,
    status text NOT NULL,
    characters integer NOT NULL,
    file_name text,
    expires_at timestamp with time zone,
    attempts integer DEFAULT 1 NOT NULL,
    reserved_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT tts_usage_attempts_check CHECK ((attempts > 0)),
    CONSTRAINT tts_usage_characters_check CHECK ((characters > 0)),
    CONSTRAINT tts_usage_check CHECK ((((status = 'done'::text) AND (file_name IS NOT NULL) AND (expires_at IS NOT NULL)) OR ((status <> 'done'::text) AND (file_name IS NULL) AND (expires_at IS NULL)))),
    CONSTRAINT tts_usage_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'done'::text, 'failed'::text, 'unknown'::text])))
);
CREATE TABLE public.user_accounts (
    user_id uuid NOT NULL,
    username text NOT NULL,
    password_hash text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT user_accounts_username_check CHECK ((username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'::text))
);
CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT users_timestamps_order CHECK ((updated_at >= created_at))
);
ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (token_hash);
ALTER TABLE ONLY public.conversation_turns
    ADD CONSTRAINT conversation_turns_pkey PRIMARY KEY (session_id, turn_id);
ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.llm_usage
    ADD CONSTRAINT llm_usage_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.stt_usage
    ADD CONSTRAINT stt_usage_pkey PRIMARY KEY (session_id, turn_id);
ALTER TABLE ONLY public.tts_usage
    ADD CONSTRAINT tts_usage_pkey PRIMARY KEY (session_id, turn_id);
ALTER TABLE ONLY public.user_accounts
    ADD CONSTRAINT user_accounts_pkey PRIMARY KEY (user_id);
ALTER TABLE ONLY public.user_accounts
    ADD CONSTRAINT user_accounts_username_key UNIQUE (username);
ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
CREATE INDEX auth_sessions_expires_at_idx ON public.auth_sessions USING btree (expires_at);
CREATE INDEX conversations_owner_idx ON public.conversations USING btree (user_id, created_at DESC, id);
CREATE INDEX llm_usage_day_user_idx ON public.llm_usage USING btree (day, user_id);
CREATE INDEX llm_usage_open_idx ON public.llm_usage USING btree (session_id, turn_id) WHERE (used_tokens IS NULL);
CREATE INDEX stt_usage_day_user_idx ON public.stt_usage USING btree (day, user_id);
CREATE INDEX tts_usage_day_user_idx ON public.tts_usage USING btree (day, user_id);
ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.user_accounts(user_id) ON DELETE CASCADE;
ALTER TABLE ONLY public.conversation_turns
    ADD CONSTRAINT conversation_turns_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.conversations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
ALTER TABLE ONLY public.llm_usage
    ADD CONSTRAINT llm_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
ALTER TABLE ONLY public.stt_usage
    ADD CONSTRAINT stt_usage_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.conversations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.stt_usage
    ADD CONSTRAINT stt_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
ALTER TABLE ONLY public.tts_usage
    ADD CONSTRAINT tts_usage_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.conversations(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.tts_usage
    ADD CONSTRAINT tts_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
ALTER TABLE ONLY public.user_accounts
    ADD CONSTRAINT user_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
