-- Read-only: select the affected database in phpMyAdmin before running.
-- Returns table metadata only, never WordPress content or option values.
SELECT
  TABLE_NAME AS table_name,
  ENGINE AS storage_engine,
  TABLE_ROWS AS estimated_rows,
  ROUND(COALESCE(DATA_LENGTH, 0) / 1024, 1) AS data_kib,
  ROUND(COALESCE(INDEX_LENGTH, 0) / 1024, 1) AS index_kib,
  ROUND((COALESCE(DATA_LENGTH, 0) + COALESCE(INDEX_LENGTH, 0)) / 1024, 1) AS total_kib,
  ROUND(COALESCE(DATA_FREE, 0) / 1024, 1) AS reported_free_kib,
  CASE
    WHEN LOWER(TABLE_NAME) LIKE '%!_actionscheduler!_logs' ESCAPE '!' THEN 'Scheduled-job logs: investigate retention'
    WHEN LOWER(TABLE_NAME) LIKE '%!_actionscheduler!_actions' ESCAPE '!' THEN 'Job queue: protect pending and failed-job evidence'
    WHEN LOWER(TABLE_NAME) LIKE '%!_posts' ESCAPE '!' THEN 'Published content and revisions: inspect separately'
    WHEN LOWER(TABLE_NAME) LIKE '%!_postmeta' ESCAPE '!' THEN 'Content and media metadata: protect'
    WHEN LOWER(TABLE_NAME) LIKE '%!_options' ESCAPE '!' THEN 'Settings and transients: protect settings'
    ELSE 'Identify owner before considering any cleanup'
  END AS review_hint
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_TYPE = 'BASE TABLE'
ORDER BY total_kib DESC, table_name ASC;
