# AI cost explorer

An official Databricks AppKit 0.84 Node/TypeScript/React app. Uses the **Analytics SQL warehouse** plugin, not Lakebase or a Python backend.

## Local setup

Prerequisites: Node 22+ (tested on Node 26), pnpm 11.0.8 (package.json pins it), Databricks CLI 1.30+ and an authenticated DEFAULT profile. AppKit versions are scaffold-managed; do not upgrade them independently.

```bash
cd ai_cost_app
pnpm install --frozen-lockfile
cp .env.example .env
DATABRICKS_CONFIG_PROFILE=DEFAULT DATABRICKS_WAREHOUSE_ID=14544c3680a3b80a pnpm run dev
```

Open http://localhost:8000. The selected warehouse is **Starter Warehouse**; override DATABRICKS_WAREHOUSE_ID for another warehouse. Credentials stay in the Databricks CLI profile, never browser code. If pnpm is not installed, `npm exec --yes --package=pnpm@10 -- pnpm <command>` bootstraps the pinned version without a global install.

### Credential-free sample mode

```bash
MOCK_DATA=1 pnpm run dev
```

MOCK_DATA is a **server-side** flag. The AppKit server omits its Analytics plugin and reports sample mode via /api/runtime; the client uses deterministic synthetic records. Typegen uses committed query types without connecting to the workspace. All mock data is visibly labeled; do not compare mock spend to invoices. For a credential-free production build/run: `MOCK_DATA=1 pnpm run build && MOCK_DATA=1 pnpm start`.

## Deployment

The scaffolded app.yaml starts the production Node server and injects DATABRICKS_WAREHOUSE_ID from the **sql-warehouse** app resource. databricks.yml declares that resource with CAN_USE on Starter Warehouse. No new warehouse or other demo bundles are deployed.

```bash
databricks bundle validate --profile DEFAULT
databricks apps validate --profile DEFAULT
databricks apps deploy --profile DEFAULT
databricks apps get ai-cost-whatif --profile DEFAULT -o json
```

Run from ai_cost_app. AppKit's project deploy validates, builds, syncs and starts the app. Never deploy the local .env or enable MOCK_DATA in production unless deliberately demonstrating sample mode. The deployed app uses its service principal, **not** the viewing user's permissions. An administrator must grant that principal the permissions below; do not distribute the app until its audience is approved for workspace-wide cost/requester data.

### Required permissions

For local runs, grant your profile identity; for deployment, grant the application's service principal:

- CAN_USE on the configured SQL warehouse.
- USE CATALOG on system; USE SCHEMA on system.billing and system.ai_gateway.
- SELECT on system.billing.usage, system.billing.list_prices, system.ai_gateway.usage, system.ai_gateway.external_model_spend.
- App access only for authorized cost-data viewers; deployment also requires Databricks Apps creation/deployment permissions.

The app does not grant privileges, resize the warehouse or write system tables.

## Data and interpretation

- **Billing:** config/queries/costs.sql reuses the reference cost-tracking logic: signed billing original/retraction/restatement quantities × effective published USD prices. Prices match account/cloud/SKU/unit and usage-start half-open validity intervals. Multiple/missing prices or an interval crossing a price boundary are flagged, not assumed free. GENIE_FREE_USAGE is explicitly $0. Null amounts are unpriced.
- **Unity Gateway:** includes MODEL_SERVING/FOUNDATION_MODEL_SERVING billing explicitly attributed to usage_metadata.ai_gateway.endpoint_id, three-part UC AI_GATEWAY fees, and external_model_spend USD provider estimates. Excludes unrelated/legacy serving endpoints. External-provider estimates are not invoice totals.
- **Genie:** includes all GENIE billing surfaces (Code, Code CLI, One, and any others present), not just GENIE_CODE. No token-level Genie estimates or model swaps are fabricated. Live discovery found no populated Genie token counts.
- **Tokens:** config/queries/tokens.sql independently aggregates model/model-provider Gateway requests by model, UC endpoint, client/coding agent/user agent and requester. It is never joined to billing, preventing request-level fan-out. Only nonnegative, complete input/output token pairs are usable for projection. Missing pairs are counted separately; unsuccessful requests with recorded tokens remain included.
- **Time/coverage:** filters use completed UTC days with an exclusive end, 1–366 days. Daily billing estimates, latest ingestion date and latest token event are shown, not guarantees of source completeness. Missing dates remain chart gaps. No prior-period comparison is implied.
- **Bounded detail:** daily totals include all groups. Structural breakdowns return the server-ranked top 50 groups per dimension (and total group count). Token summaries cover the entire selected token scope; details are capped at 500 groups. If truncated, projection is blocked; narrow the exact client/endpoint/requester scope. These are bounded aggregates, not a raw request browser.
- Queries are read-only and workspace-scoped by AppKit's server-injected workspaceId. They work without the separate reference cost-tracking bundle or destination tables.

## What-if prices and math

Edit **config/pricing.json** to persist model/alias input/output and optional cacheRead/cacheWrite USD prices **per 1M tokens**. Unverified USD defaults are null, including every model observed live. Official Databricks pricing publishes token rates in DBUs, not a verified regional USD quote for this app. No DBU-to-USD conversion is invented: enter input/output overrides before projecting. Verify model version, region and contract. Invalid/negative/nonfinite prices are rejected; a deliberate zero is supported. Alias edits share one canonical override.

UI price overrides are in-memory and reset on reload/date/token-scope changes. Each scenario has an exact scope, current observed model and replacement model. Rows are independent alternatives, not summed (so overlapping scenarios never double-count a combined saving).

- Current assumed cost = ((input − cache read − cache write) × input price + cache read × cacheRead price + cache write × cacheWrite price + output × output price) / 1,000,000. Input already includes cache classes, so they are never added twice. Missing cache prices fall back to input price with a visible warning. Both cache-write TTLs share one assumed rate. Unspecified cache counts are treated as zero.
- Projected assumed cost substitutes the replacement's separate input/output prices, holding token volumes fixed.
- Delta = projected − current; delta % = delta / current × 100 (N/A for a zero baseline unless both are zero).
- Monthly projection is an explicitly labeled **30-day run rate**: period estimate / selected calendar days × 30.

The current scenario cost is a gross model-consumption estimate, **not** Genie PAYGO billing. It can include **Genie-tagged Gateway traffic (billed as Model Serving)**, which remains separate from and non-additive with GENIE billing. Excludes GENIE billed DBUs, Gateway fees, batch/long-context rates, reasoning surcharges, negotiated discounts and changes in model quality/tokenization. Missing token pairs and MCP calls are excluded. MCP telemetry is displayed separately; a system.ai endpoint alone never attributes a request to Genie. Coding agent, session surface, user agent, invocation source and attribution confidence remain visible.

### Genie billing and coverage

The Genie KPI distinguishes absent usage, explicit free-SKU usage, priced usage and unpriced usage (known-price subtotal, never "free"). Surface/channel DBUs and free versus paid-SKU DBUs are shown separately; paid-SKU DBUs can still be unpriced. Genie Code and Code CLI bill GENIE-origin DBUs, with 150 free DBUs per human user per month, excluding service principals. Paid usage uses the regional Serverless Real-Time Inference SKU. No additional promotional discount is applied to billed DBUs. Billing supports optional Genie model/token metadata, but those fields were unpopulated in the observed records; Gateway token/cache telemetry is a separate source, not a replacement billing estimate.

Sources: [Code CLI billing](https://docs.databricks.com/aws/en/genie-code/genie-code-cli#billing), [Genie cost monitoring](https://docs.databricks.com/aws/en/genie/monitor-cost), [Databricks model pricing](https://www.databricks.com/product/pricing/proprietary-foundation-model-serving).

### Environment parameters

`databricks.yml` declares `workspace_host` and `sql_warehouse_id` bundle variables, with development defaults. The host variable configures the app runtime, and the warehouse variable configures its CAN_USE resource. The CLI cannot interpolate custom variables into its authentication `workspace.host` field (authentication runs before variable resolution), so that field is omitted: `--profile DEFAULT` selects the deployment workspace. For another workspace, select its profile and set **both** matching bundle variables with `--var workspace_host=https://WORKSPACE,sql_warehouse_id=WAREHOUSE`. Do not change only the runtime host to a different workspace than the deployment profile.

SQL validation requires environment values (or equivalent `--host`, `--warehouse-id`, `--workspace-id`, `--profile`, `--start`, `--end` arguments):

```bash
DATABRICKS_HOST=https://WORKSPACE DATABRICKS_WAREHOUSE_ID=WAREHOUSE DATABRICKS_WORKSPACE_ID=WORKSPACE_ID pnpm run validate:sql --profile DEFAULT
```

## Verification

```bash
pnpm install --frozen-lockfile
DATABRICKS_CONFIG_PROFILE=DEFAULT pnpm run typegen --wait
pnpm run typecheck
pnpm run lint
pnpm run lint:ast-grep
pnpm run test
DATABRICKS_CONFIG_PROFILE=DEFAULT pnpm run build
pnpm exec playwright install chromium
pnpm run test:smoke
pnpm run test:e2e
pnpm run validate:sql
```

Pure TypeScript billing/projection logic is in shared/costs.ts with adjacent Vitest tests. Playwright smoke boots the **AppKit local dev server** in mock mode with workspace auth/warehouse variables blank, checks browser errors and asserts no workspace requests. E2E covers multiple scenarios, exact client scope, zero-price overrides and reset. Generated query types are committed; generated declarations are excluded from ESLint because AppKit emits unused type imports. Build output/node_modules/.env/test artifacts are ignored.

Live SQL validation executes both queries (aggregate result counts and numeric checksums, no raw requester records) against Starter Warehouse using DEFAULT. See VERIFICATION.md for exact commands, output, counts and validation limitations.

[Future work](future_work.md)
