-- @param start_date DATE = 2026-12-01
-- @param end_date DATE = 2026-12-16
-- @param scope_type STRING = all
-- @param scope_value STRING
WITH source AS (
  SELECT coalesce(model_metadata.destination_model, destination_model, model_metadata.destination_name, destination_name, service_name, endpoint_name, 'Unknown') AS model,
    coalesce(service_name, endpoint_name, 'Unknown') AS endpoint,
    session_metadata.coding_agent AS coding_agent,
    session_metadata.surface AS session_surface,
    user_agent,
    invocation_metadata.source AS invocation_source,
    CASE WHEN (lower(session_metadata.coding_agent) = 'genie' OR lower(user_agent) LIKE '%genie-tui%')
      AND (service_type = 'MCP_SERVICE' OR mcp_metadata.server_type IS NOT NULL)
      THEN 'Genie-tagged MCP traffic (not model inference)'
      WHEN lower(session_metadata.coding_agent) = 'genie' OR lower(user_agent) LIKE '%genie-tui%'
      THEN 'Genie-tagged Gateway traffic (billed as Model Serving)'
      ELSE coalesce(session_metadata.coding_agent, mcp_metadata.client_name, user_agent, 'Unknown') END AS client,
    CASE WHEN lower(user_agent) LIKE '%genie-tui%' AND coalesce(lower(session_metadata.coding_agent), '') <> 'genie' THEN 'inferred'
      WHEN session_metadata.coding_agent IS NOT NULL OR mcp_metadata.client_name IS NOT NULL THEN 'confirmed'
      WHEN user_agent IS NOT NULL AND user_agent <> '' THEN 'inferred' ELSE 'unknown' END AS attribution_status,
    CASE WHEN service_type = 'MCP_SERVICE' OR mcp_metadata.server_type IS NOT NULL THEN 'mcp'
      WHEN service_type IN ('MODEL_SERVICE', 'MODEL_PROVIDER_SERVICE')
        OR (service_type IS NULL AND (destination_model IS NOT NULL OR input_tokens IS NOT NULL))
        THEN 'model_inference' ELSE 'unknown' END AS request_kind,
    coalesce(requester, identity_metadata.run_as, 'Unknown') AS requester,
    input_tokens, output_tokens,
    token_details.cache_read_input_tokens AS cache_read_tokens,
    coalesce(token_details.cache_creation_input_tokens,
      coalesce(token_details.cache_creation_5m_input_tokens, 0) + coalesce(token_details.cache_creation_1h_input_tokens, 0)) AS cache_write_tokens,
    token_details.cache_creation_5m_input_tokens AS cache_write_5m_tokens,
    token_details.cache_creation_1h_input_tokens AS cache_write_1h_tokens,
    event_time
  FROM system.ai_gateway.usage
  WHERE workspace_id = :workspaceId
    AND event_time >= to_timestamp(concat(cast(:start_date AS STRING), 'T00:00:00Z'))
    AND event_time < to_timestamp(concat(cast(:end_date AS STRING), 'T00:00:00Z'))
), scoped AS (
  SELECT * FROM source WHERE :scope_type = 'all'
    OR (:scope_type = 'endpoint' AND endpoint = :scope_value)
    OR (:scope_type = 'client' AND client = :scope_value)
    OR (:scope_type = 'requester' AND requester = :scope_value)
), detail AS (
  SELECT model, endpoint, client, requester, coding_agent, session_surface, user_agent, invocation_source,
    attribution_status, request_kind,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN input_tokens END) AS input_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN output_tokens END) AS output_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN coalesce(cache_read_tokens, 0) END) AS cache_read_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN coalesce(cache_write_tokens, 0) END) AS cache_write_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN coalesce(cache_write_5m_tokens, 0) END) AS cache_write_5m_tokens,
    sum(CASE WHEN input_tokens >= 0 AND output_tokens >= 0 THEN coalesce(cache_write_1h_tokens, 0) END) AS cache_write_1h_tokens,
    count(*) AS requests,
    count_if(input_tokens IS NULL OR output_tokens IS NULL OR input_tokens < 0 OR output_tokens < 0) AS missing_requests,
    cast(max(event_time) AS STRING) AS freshness
  FROM scoped GROUP BY model, endpoint, client, requester, coding_agent, session_surface, user_agent,
    invocation_source, attribution_status, request_kind
), combined AS (
  SELECT *, count(*) OVER () AS total_groups, 'detail' AS kind FROM detail
  UNION ALL
  SELECT 'All models', 'All endpoints', 'All clients', 'All requesters',
    NULL, NULL, NULL, NULL, 'unknown', 'model_inference',
    sum(input_tokens), sum(output_tokens), sum(cache_read_tokens), sum(cache_write_tokens),
    sum(cache_write_5m_tokens), sum(cache_write_1h_tokens), sum(requests), sum(missing_requests),
    max(freshness), (SELECT count(*) FROM detail), 'summary'
  FROM detail WHERE request_kind = 'model_inference'
)
SELECT * FROM combined
ORDER BY kind DESC, requests DESC, model, endpoint, client, requester, request_kind, user_agent
LIMIT 501
