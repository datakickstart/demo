-- @param start_date DATE = 2026-12-01
-- @param end_date DATE = 2026-12-16
WITH source AS (
  SELECT * FROM system.billing.usage
  WHERE workspace_id = :workspaceId
    AND usage_date >= :start_date AND usage_date < :end_date
    AND (
      billing_origin_product = 'GENIE'
      OR (billing_origin_product IN ('MODEL_SERVING', 'FOUNDATION_MODEL_SERVING')
        AND usage_metadata.ai_gateway.endpoint_id IS NOT NULL)
      OR (billing_origin_product = 'AI_GATEWAY'
        AND size(split(usage_metadata.endpoint_name, '[.]')) = 3)
    )
), matches AS (
  SELECT u.account_id, u.record_id, count(p.sku_name) AS price_matches,
    max(coalesce(p.pricing.effective_list.default, p.pricing.default)) AS unit_price,
    max(CASE WHEN p.price_end_time IS NOT NULL AND u.usage_end_time > p.price_end_time THEN 1 ELSE 0 END) AS crosses_boundary
  FROM source u
  LEFT JOIN system.billing.list_prices p
    ON u.account_id = p.account_id AND u.cloud = p.cloud
    AND u.sku_name = p.sku_name AND u.usage_unit = p.usage_unit
    AND p.currency_code = 'USD' AND u.usage_start_time >= p.price_start_time
    AND (p.price_end_time IS NULL OR u.usage_start_time < p.price_end_time)
  GROUP BY u.account_id, u.record_id
), priced AS (
  SELECT u.usage_date,
    CASE WHEN u.billing_origin_product = 'GENIE' THEN 'Genie' ELSE 'Unity Gateway' END AS product,
    CASE WHEN u.billing_origin_product = 'GENIE' THEN
      CASE u.usage_metadata.genie.surface
        WHEN 'GENIE_CODE' THEN 'Genie Code'
        WHEN 'GENIE_CODE_CLI' THEN 'Genie Code CLI'
        WHEN 'GENIE_ONE' THEN 'Genie One'
        WHEN 'GENIE_AGENTS' THEN 'Genie Agents'
        ELSE 'Genie - unknown surface' END
      ELSE 'Not Genie billing' END AS genie_surface,
    coalesce(u.usage_metadata.genie.channel, 'Unknown') AS channel,
    CASE WHEN u.sku_name = 'GENIE_FREE_USAGE' THEN 'free'
      WHEN m.price_matches = 1 AND m.crosses_boundary = 0 AND m.unit_price IS NOT NULL
        AND u.usage_quantity IS NOT NULL THEN 'priced' ELSE 'unpriced' END AS pricing_status,
    CASE WHEN u.billing_origin_product = 'GENIE' AND u.usage_unit = 'DBU'
      AND u.sku_name = 'GENIE_FREE_USAGE' THEN cast(u.usage_quantity AS DOUBLE) ELSE 0D END AS free_dbus,
    CASE WHEN u.billing_origin_product = 'GENIE' AND u.usage_unit = 'DBU'
      AND u.sku_name <> 'GENIE_FREE_USAGE' THEN cast(u.usage_quantity AS DOUBLE) ELSE 0D END AS paid_dbus,
    coalesce(u.usage_metadata.ai_gateway.endpoint_name, u.usage_metadata.endpoint_name, 'Unattributed') AS endpoint,
    coalesce(u.usage_metadata.ai_gateway.destination_model, u.usage_metadata.genie.surface, 'Unattributed') AS model,
    coalesce(u.identity_metadata.run_as, u.identity_metadata.run_by, u.identity_metadata.created_by, 'Unattributed') AS requester,
    CASE
      WHEN u.sku_name = 'GENIE_FREE_USAGE' THEN 0D
      WHEN m.price_matches = 1 AND m.crosses_boundary = 0 AND m.unit_price IS NOT NULL
        THEN cast(u.usage_quantity * m.unit_price AS DOUBLE)
      ELSE NULL
    END AS cost_usd,
    CASE WHEN u.sku_name = 'GENIE_FREE_USAGE' THEN 0
      WHEN m.price_matches <> 1 OR m.crosses_boundary <> 0 OR m.unit_price IS NULL OR u.usage_quantity IS NULL THEN 1 ELSE 0 END AS unpriced,
    u.ingestion_date AS freshness
  FROM source u JOIN matches m ON u.account_id = m.account_id AND u.record_id = m.record_id
  UNION ALL
  SELECT usage_date, 'Unity Gateway',
    'Not Genie billing', 'External provider',
    CASE WHEN usage_unit = 'USD' AND usage_quantity IS NOT NULL THEN 'priced' ELSE 'unpriced' END,
    0D, 0D,
    coalesce(usage_metadata.endpoint_name, 'Unattributed'),
    coalesce(usage_metadata.model, 'Unattributed'),
    coalesce(identity_metadata.run_as, identity_metadata.run_by, 'Unattributed'),
    CASE WHEN usage_unit = 'USD' THEN cast(usage_quantity AS DOUBLE) ELSE NULL END,
    CASE WHEN usage_unit <> 'USD' OR usage_unit IS NULL OR usage_quantity IS NULL THEN 1 ELSE 0 END,
    ingestion_date
  FROM system.ai_gateway.external_model_spend
  WHERE workspace_id = :workspaceId AND usage_date >= :start_date AND usage_date < :end_date
), aggregates AS (
  SELECT 'daily' AS dimension, cast(usage_date AS STRING) AS label, product, genie_surface, channel, pricing_status,
    sum(free_dbus) AS free_dbus, sum(paid_dbus) AS paid_dbus,
    sum(cost_usd) AS cost_usd, sum(unpriced) AS unpriced, count(*) AS records, max(freshness) AS freshness
  FROM priced GROUP BY usage_date, product, genie_surface, channel, pricing_status
  UNION ALL
  SELECT dimension, label, product, genie_surface, channel, pricing_status,
    sum(free_dbus), sum(paid_dbus), sum(cost_usd), sum(unpriced), count(*), max(freshness)
  FROM priced
  LATERAL VIEW stack(5, 'product', product, 'endpoint', endpoint, 'model', model, 'requester', requester,
    'genie_surface', genie_surface) dims AS dimension, label
  WHERE dimension <> 'genie_surface' OR product = 'Genie'
  GROUP BY dimension, label, product, genie_surface, channel, pricing_status
), ranked AS (
  SELECT *, row_number() OVER (PARTITION BY dimension ORDER BY abs(cost_usd) DESC NULLS LAST, label, product) AS position,
    count(*) OVER (PARTITION BY dimension) AS dimension_rows
  FROM aggregates
)
SELECT dimension, label, product, genie_surface, channel, pricing_status, free_dbus, paid_dbus,
  cost_usd, unpriced, records, cast(freshness AS STRING) AS freshness, dimension_rows
FROM ranked WHERE dimension IN ('daily', 'genie_surface') OR position <= 50
ORDER BY dimension, label, product
