-- @param start_date DATE = 2026-12-01
-- @param end_date DATE = 2026-12-16
-- @param scope_type STRING = all
-- @param scope_value STRING
WITH source AS (
  SELECT coalesce(model_metadata.destination_model, destination_model, model_metadata.destination_name, destination_name, service_name, endpoint_name, 'Unknown') AS model,
    coalesce(service_name, endpoint_name, 'Unknown') AS endpoint,
    coalesce(session_metadata.coding_agent, mcp_metadata.client_name, user_agent, 'Unknown') AS client,
    coalesce(requester, identity_metadata.run_as, 'Unknown') AS requester,
    input_tokens, output_tokens, event_time
  FROM system.ai_gateway.usage
  WHERE workspace_id = :workspaceId
    AND event_time >= to_timestamp(concat(cast(:start_date AS STRING), 'T00:00:00Z'))
    AND event_time < to_timestamp(concat(cast(:end_date AS STRING), 'T00:00:00Z'))
    AND (service_type IN ('MODEL_SERVICE', 'MODEL_PROVIDER_SERVICE') OR service_type IS NULL)
), scoped AS (
  SELECT * FROM source WHERE :scope_type = 'all'
    OR (:scope_type = 'endpoint' AND endpoint = :scope_value)
    OR (:scope_type = 'client' AND client = :scope_value)
    OR (:scope_type = 'requester' AND requester = :scope_value)
), detail AS (
  SELECT model, endpoint, client, requester,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN input_tokens END) AS input_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN output_tokens END) AS output_tokens,
    count(*) AS requests,
    count_if(input_tokens IS NULL OR output_tokens IS NULL OR input_tokens < 0 OR output_tokens < 0) AS missing_requests,
    cast(max(event_time) AS STRING) AS freshness
  FROM scoped GROUP BY model, endpoint, client, requester
), combined AS (
  SELECT *, count(*) OVER () AS total_groups, 'detail' AS kind FROM detail
  UNION ALL
  SELECT 'All models', 'All endpoints', 'All clients', 'All requesters',
    sum(input_tokens), sum(output_tokens), sum(requests), sum(missing_requests), max(freshness), count(*), 'summary'
  FROM detail
)
SELECT * FROM combined
ORDER BY kind DESC, requests DESC, model, endpoint, client, requester
LIMIT 501
