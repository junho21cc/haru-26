-- 5단계 첫 스키마. 앱의 기록 형식(하루 기록, meta, 계획 버전)을 필드 단위로 동기화합니다.
-- 정규화한 테이블(database.md 2절)은 서버에서 통계·추천을 계산할 때 이 표에서 옮깁니다.
--
-- 접근 통제 (database.md 5절)
-- 1. API는 요청마다 한 트랜잭션에서 SET LOCAL ROLE haru_api, set_config('app.user_id') 뒤 조회합니다.
-- 2. 개인 테이블은 RLS를 켜고 FORCE 합니다. 테이블 소유자도 정책을 따릅니다.
-- 3. 쿼리에도 user_id 조건을 넣어 이중으로 막습니다.

-- 비밀번호 해시(bcrypt)를 DB에서 계산합니다. Neon과 PGlite 모두 지원합니다.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 아이디는 소문자로 저장합니다. 이메일 등 다른 개인정보는 받지 않습니다.
CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{4,20}$'),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 로그인·가입 시도 횟수. key는 'login:아이디' 또는 'ip:'+IP의 SHA-256. API 역할은 접근할 수 없습니다.
CREATE TABLE auth_throttle (
  key text PRIMARY KEY,
  count integer NOT NULL,
  window_start timestamptz NOT NULL
);

-- 세션 토큰은 해시만 저장합니다. 로그인 전에 찾아야 해서 RLS 대상이 아닙니다.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE consents (
  user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('health', 'overseas')),
  version text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, kind)
);

CREATE SEQUENCE record_seq;

-- kind: day(key = YYYY-MM-DD) · meta(key = 'meta') · plans(key = 'plans')
-- fields: { 필드: 값 }, field_revs: { 필드: 마지막으로 바뀐 revision }
CREATE TABLE records (
  user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('day', 'meta', 'plans')),
  key text NOT NULL CHECK (key ~ '^(\d{4}-\d{2}-\d{2}|meta|plans)$'),
  fields jsonb NOT NULL DEFAULT '{}',
  field_revs jsonb NOT NULL DEFAULT '{}',
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  seq bigint NOT NULL DEFAULT nextval('record_seq'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, key)
);
CREATE INDEX records_seq ON records (user_id, seq);

-- 같은 작업을 두 번 보내도 한 번만 적용합니다.
CREATE TABLE sync_ops (
  user_id uuid NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, operation_id)
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'haru_api') THEN CREATE ROLE haru_api NOLOGIN; END IF;
END $$;
GRANT haru_api TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO haru_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON consents, records, sync_ops TO haru_api;
GRANT SELECT (id, username, created_at) ON app_users TO haru_api;
GRANT USAGE ON SEQUENCE record_seq TO haru_api;

ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE records ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_ops ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents FORCE ROW LEVEL SECURITY;
ALTER TABLE records FORCE ROW LEVEL SECURITY;
ALTER TABLE sync_ops FORCE ROW LEVEL SECURITY;

-- app.user_id가 없거나 빈 값이면 NULL이 되어 어떤 행도 보이지 않습니다.
CREATE POLICY own_consents ON consents USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY own_records ON records USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY own_ops ON sync_ops USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
