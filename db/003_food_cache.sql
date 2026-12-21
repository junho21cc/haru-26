-- 6-3b: 공공 식품영양성분 DB 검색 캐시(doc/food-database.md §5). 공용 데이터라 사용자 열이 없고 RLS도 없습니다.
-- 검색어(정규화한 것)와 정규화한 결과만 둡니다. 누가 찾았는지는 남기지 않습니다.
CREATE TABLE IF NOT EXISTS food_cache (
  query text PRIMARY KEY CHECK (char_length(query) BETWEEN 1 AND 40),
  items jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON food_cache TO haru_api;
