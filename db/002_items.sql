-- 6-0: 엔티티 문서(결정 D6). records에 kind 'item'을 더합니다. 키는 '{종류}:{id}'(web/src/domain/entities.js).
-- 기존 행과 정책은 그대로이고 검사 조건만 넓힙니다. 001의 이름 없는 CHECK는 PostgreSQL이 붙인 이름을 씁니다.
ALTER TABLE records DROP CONSTRAINT records_kind_check;
ALTER TABLE records ADD CONSTRAINT records_kind_check CHECK (kind IN ('day', 'meta', 'plans', 'item'));
ALTER TABLE records DROP CONSTRAINT records_key_check;
ALTER TABLE records ADD CONSTRAINT records_key_check CHECK (
  (kind = 'day' AND key ~ '^\d{4}-\d{2}-\d{2}$') OR
  (kind = 'meta' AND key = 'meta') OR
  (kind = 'plans' AND key = 'plans') OR
  (kind = 'item' AND key ~ '^[a-z][a-zA-Z]{1,15}:[a-z0-9][a-z0-9.-]{0,127}$')
);
