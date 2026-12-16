# Future work: AI Cost Explorer (`ai_cost_app`)

These follow-ups came out of the cross-vendor review of PR #4 (head `1a3d66f`). The review approved the PR with no blocking issues. The items below are non-blocking. They are listed by priority.

## 1. Pricing defaults (high value)

- **Populate default model prices from billing data.** Every price in `config/pricing.json` is currently `null`, so the what-if projector shows nothing until a user enters overrides. Derive defaults from two sources:
  - Databricks' published per-model token rates, expressed as DBUs per 1M input/output/cache tokens.
  - The $/DBU in `system.billing.list_prices` for the matching SKU.

  Label derived prices as list-price estimates. Keep UI overrides. Leave a model `null` only when no published rate exists.

## 2. Correctness and UX

- **Duplicate breakdown labels (fix before or soon after merge).** In `config/queries/costs.sql`, the stacked aggregate groups the product, endpoint, model and requester dimensions by `genie_surface, channel, pricing_status`. As a result the breakdown table repeats labels: "Genie / Genie" appears once per surface, and Unity Gateway is split into priced and unpriced rows. The repeats also use up the top-50 cap.
  - Fix: in the stacked branch, group only by `dimension, label, product`. Keep the surface split only for `dimension = 'genie_surface'`.
- **Token-group fan-out and the 500-group cap.** `config/queries/tokens.sql` groups by the raw `user_agent`, which includes version strings, plus several attribution fields. In larger workspaces this can exceed 500 groups and disable projections.
  - Fix: normalize `user_agent` by stripping versions, or drop it from the grain.
  - Fix: compute the projection gate's `total_groups` from `request_kind = 'model_inference'` rows only.
- **Explicit coding agent should win over the user-agent heuristic.** In `tokens.sql`, a `genie-tui` user agent currently overrides a non-null `session_metadata.coding_agent`.
  - Fix: apply the user-agent fallback only when `coding_agent IS NULL`.
- **NULL-SKU Genie rows drop out of DBU totals.** `u.sku_name <> 'GENIE_FREE_USAGE'` evaluates to NULL for NULL SKUs, so those DBUs land in neither `free_dbus` nor `paid_dbus`. They are still correctly flagged as unpriced.
  - Fix: `coalesce(u.sku_name, '') <> 'GENIE_FREE_USAGE'`.
- **Per-series partial flag on the trend.** A day is currently marked partial if any row is unpriced, so an unpriced Gateway row also flags the Genie series.
  - Fix: use separate `partialGateway` and `partialGenie` flags.

## 3. Deployment safety

- **`workspace_host` default.** In `databricks.yml`, the app's `DATABRICKS_HOST` defaults to the dev host. A deploy with a different profile and no `--var workspace_host=…` points the app at the wrong workspace.
  - Fix: use `${workspace.host}`, or drop the override and rely on the host that Apps injects.

## 4. Verification gaps

- **Cache-token semantics per provider.** Projection math assumes Gateway `input_tokens` already includes cache-read and cache-write tokens. This fits the observed totals but has not been checked per provider family. Some providers report cache tokens separately.
  - Run a live check for rows where `input_tokens < cache_read + cache_write`, per provider, and record the result in `VERIFICATION.md`.
  - Optionally, show a per-group coverage warning instead of failing the scenario.
- **External-provider spend is unexercised.** `system.ai_gateway.external_model_spend` was empty during validation. That branch is validated for schema and execution only.
- **Recent Genie Code CLI telemetry.** Recent `GENIE_CODE_CLI` billing records (billed as GENIE, free tier) have no identifiable matching rows in `system.ai_gateway.usage`. Older `genie-tui/0.2.1` traffic (Oct 31 to Nov 1) did appear there, billed as Model Serving. Find out why, and whether per-request CLI attribution is possible.

## 5. Nits

- The `genie_surface` dimension rows emitted by `costs.sql` are not read by the UI. Either use them or drop them.
- When Genie usage mixes free and priced rows, the KPI says "priced GENIE billing" without mentioning the free share.
- `scripts/validate-sql.ts` builds SQL with escaped literals rather than bound parameters. This is acceptable for a local dev script, but worth aligning with the app's bound-parameter queries.

## 6. Reference SQL outside the app

- `genie_code/cost_tracking/sql/genie_code_daily_costs.sql` filters to `GENIE_CODE` only, which excludes Genie Code CLI and Genie One. If that table is meant to cover both Code products, include `GENIE_CODE_CLI` and add the surface to its output grain.
