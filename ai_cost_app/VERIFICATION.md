# PR #4 fix verification

All paths in this report are repository-relative. Personal identity and workspace-user paths are redacted.

## Scope

A1–A3: GENIE-origin billing remains separate from Gateway consumption; explicit free SKUs, pricing status, channels and per-surface DBUs are exposed. The KPI distinguishes absent, free, priced and unpriced usage. No token estimate is added to Genie billed dollars.

B4–B6: Request telemetry retains coding agent, surface, user agent, invocation source, attribution confidence, request kind, and cache read/write/TTL classes. MCP calls are separate and excluded from projections. Genie-tagged Gateway inference has its own Model Serving label. Cache rates are optional, with a visible input-rate fallback and no double counting. Every observed inference model is in pricing.json; unverified USD prices are null and require overrides, rather than invented prices.

C7–C12: Canonical alias overrides, partial-day known-price trends, client/tool telemetry breakdown, independent token scoping, redaction, and bundle/environment parameters are implemented. The CLI does not support custom-variable interpolation in authentication workspace.host; the deployment profile selects the workspace, while the workspace_host bundle variable sets the app runtime host. Both must match, as documented in README.md.

## Green gates

Run from `ai_cost_app/` on 2026-12-16. This exact launcher exited 0:

```bash
DATABRICKS_CONFIG_PROFILE=DEFAULT \
DATABRICKS_HOST=https://adb-7923129632668114.14.azuredatabricks.net \
DATABRICKS_WORKSPACE_ID=7923129632668114 \
DATABRICKS_WAREHOUSE_ID=14544c3680a3b80a \
npm exec --yes --package=pnpm@10 -- sh -c 'set -e; pnpm install --frozen-lockfile; pnpm run typegen --wait; pnpm run typecheck; pnpm run lint; pnpm run lint:ast-grep; pnpm run test; pnpm run build; pnpm run test:smoke; pnpm run test:e2e; pnpm run validate:sql --profile DEFAULT; databricks bundle validate --profile DEFAULT'
```

The requested pnpm@10 launcher honors the existing packageManager pin; install reports pnpm v11.0.8. No manager/version changes were made.

| Gate                                           | Result / relevant output                                         |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`               | Exit 0; Already up to date                                       |
| `pnpm run typegen --wait`                      | Exit 0; both queries described; committed query types updated    |
| `pnpm run typecheck`                           | Exit 0; server and client tsc builds                             |
| `pnpm run lint`                                | Exit 0; ESLint                                                   |
| `pnpm run lint:ast-grep`                       | Exit 0; 24 TypeScript files; no violations                       |
| `pnpm run test`                                | Exit 0; **52 collected test cases**, 2 test files                |
| `pnpm run build`                               | Exit 0; production server and client built                       |
| `pnpm run test:smoke`                          | Exit 0; 1 browser test passed, credential-free mock boot         |
| `pnpm run test:e2e`                            | Exit 0; 4 browser tests passed (includes the smoke test)         |
| `pnpm run validate:sql --profile DEFAULT`      | Exit 0; both queries executed live on warehouse 14544c3680a3b80a |
| `databricks bundle validate --profile DEFAULT` | Exit 0; Validation OK                                            |

Unit file set: `shared/costs.test.ts`, `server/offline-client.test.ts`. Browser file set: `tests/smoke.spec.ts`, `tests/scenarios.spec.ts`, `tests/attribution.spec.ts`. Counts refer to collected cases, not test-function declarations. Regression cases include alias edits, free/absent/unpriced/zero-priced Genie, signed billing corrections, partial trends, cache-specific and fallback rates, zero/invalid cache prices, MCP exclusion and client aggregation. Browser tests also verify that token-scope changes retain dashboard state and issue no additional costs request.

Non-blocking tool warnings: npm reports the pnpm-specific enable-pre-post-scripts setting; Node reports module.register deprecation; Playwright reports NO_COLOR/FORCE_COLOR. Production build reports its existing large-chunk advisory. All commands exit 0.

## Live SQL

Both shipped queries execute live with DEFAULT for `[2026-11-16, 2026-12-16)`. No shipped query is unvalidated. Billing and token data are independently aggregated, never joined.

| Query        | Rows | Checks                                                                           |
| ------------ | ---: | -------------------------------------------------------------------------------- |
| `costs.sql`  |   54 | Known-price total USD 41.523176; 0 unpriced records                              |
| `tokens.sql` |   63 | 62 detail groups plus summary; model inference input 47,650,748 / output 531,270 |

Genie per-surface billed usage from the same costs query (all free SKU, paid DBUs 0, billed USD 0, unpriced records 0):

| Surface        |  Free DBUs | Paid-SKU DBUs | Billed USD |
| -------------- | ---------: | ------------: | ---------: |
| Genie Code     |  54.043375 |             0 |          0 |
| Genie Code CLI |  43.786700 |             0 |          0 |
| Genie One      | 114.851412 |             0 |          0 |

Official pricing reference: https://www.databricks.com/product/pricing/proprietary-foundation-model-serving . Published model DBU token rates are not substituted for verified regional USD rates. All catalog USD values remain null pending explicit user assumptions. Observed models include claude-haiku-4-5, claude-haiku-5-5, claude-opus-5-5, claude-sonnet-5, claude-sonnet-5-5, glm-5-3, gpt-5-6-luna, gpt-5-6-sol, gpt-6-1-sol and gpt-6-2-sol; UC-prefixed variants resolve to the same canonical price.

## Deployment

The application code at commit `c6f4f7ca93a3fb928e26dd19a4000cdf1a3a501b` is deployed. Subsequent verification-only changes do not alter runtime code.

Commands, from `ai_cost_app/`, all exit 0:

```bash
databricks bundle validate --strict --profile DEFAULT
databricks bundle deploy --profile DEFAULT
databricks bundle run app --profile DEFAULT
databricks apps get ai-cost-whatif --profile DEFAULT -o json
databricks apps logs ai-cost-whatif --profile DEFAULT --tail-lines 35
```

Deploy output: 17 files uploaded; 1 resource changed; traffic switched successfully. `bundle run app` also reports traffic switched successfully. Status checked after the run: **RUNNING**, 1 instance, compute ACTIVE, active deployment **SUCCEEDED**, no pending deployment. Active deployment ID: `01f1f98047031cdb98bbbc987afcf948`.

URL: https://ai-cost-whatif-7923129632668114.14.azure.databricksapps.com

Relevant production logs, with only startup evidence retained:

```text
2026-12-16T18:41:47Z [APP] $ NODE_ENV=production node --env-file-if-exists=./.env ./dist/server.js
2026-12-16T18:41:47Z [APP] ./.env not found. Continuing without it.
2026-12-16T18:41:48Z [APP] [appkit:server] Server running on http://0.0.0.0:8000
2026-12-16T18:41:48Z [APP] [appkit:server] Mode: production (static)
2026-12-16T18:41:48Z [BUILD] [INFO] Traffic switched to new app
2026-12-16T18:41:48Z [BUILD] [INFO] Deployment successful
```

The old process then gracefully shuts down as part of the traffic handover. Both actual deployed endpoints were called with a DEFAULT OAuth access token held only in memory (never logged or written), using AppKit `sql.date` / `sql.string` parameters and JSON_ARRAY format. The SSE stream was checked for errors and a nonempty result event, not just an HTTP status. Field assertions checked the new schemas to rule out responses from the previous app version. `/api/runtime` returns HTTP 200 and `mock=false`.

| Deployed endpoint                  | HTTP | Result                                                                                                                                                     |
| ---------------------------------- | ---: | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/analytics/query/costs`  |  200 | 54 rows; daily total USD 41.523176; Genie status free; all three surface DBU and USD figures match the live table above                                    |
| `POST /api/analytics/query/tokens` |  200 | 63 rows = 62 detail + summary; 37 inference groups, 25 separate MCP groups; input 47,650,748, output 531,270, cache read 39,291,146, cache write 4,185,408 |

These requests use the same date range as live SQL validation. The Genie KPI shows **$0.00 billed · Usage present · free SKU**, with displayed DBUs per surface: Code **54.043**, Code CLI **43.787**, One **114.851**. The surface table also shows zero paid-SKU DBUs and zero billed dollars. No privileges were granted or changed by this implementation.

## Final audit

All A1–A3, B4–B6 and C7–C12 items are completed; none is deferred. Null model prices are intentional, required assumptions, not missing implementation. The final tracked-file grep for personal identity, machine home/temporary paths and workspace-user directories returns no matches. Build output, dependencies, credentials and raw diagnostic logs are ignored and uncommitted. No new PR is opened and no merge is performed; the existing feature branch updates PR #4.
