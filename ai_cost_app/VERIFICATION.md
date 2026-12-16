# Verification — 2026-12-16

All commands below ran in `ai_cost_app/` on branch `feat/ai-cost-whatif-app`. Node 26.7.0, scaffold-pinned pnpm 11.0.8, Databricks CLI 1.30.0; DEFAULT profile and Starter Warehouse `14544c3680a3b80a`.

## Exact gate command

pnpm was not globally installed. The npm launcher below bootstraps pnpm 10, which honors packageManager and runs the pinned pnpm 11.0.8. Each `pnpm run` uses the scaffolded scripts (plus the documented smoke/E2E/live-SQL scripts).

```bash
DATABRICKS_CONFIG_PROFILE=DEFAULT DATABRICKS_WAREHOUSE_ID=14544c3680a3b80a npm exec --yes --package=pnpm@10 -- sh -c 'set -e; pnpm install --frozen-lockfile; pnpm run typegen --wait; pnpm run typecheck; pnpm run lint; pnpm run lint:ast-grep; pnpm run test; pnpm run build; pnpm run test:smoke; pnpm run test:e2e; pnpm run validate:sql; databricks apps validate --profile DEFAULT; databricks bundle validate --profile DEFAULT' > .smoke-test/green-gates.log 2>&1; result=$?; cat .smoke-test/green-gates.log; exit $result
```

Exit status: **0**. Complete output (terminal color escapes and trailing whitespace removed) follows.

## Counts and file sets

- Vitest: **38 collected test cases**, from **29 test functions** (parameterized cases expanded), across `shared/costs.test.ts` and `server/offline-client.test.ts`.
- Smoke: **1 test case / 1 function**, `tests/smoke.spec.ts`.
- E2E: **2 test cases / 2 functions**, `tests/smoke.spec.ts` and `tests/scenarios.spec.ts`. The smoke case is the same test rerun, not a third unique browser test.
- Typecheck covers server, shared, config, scripts, Playwright tests/config and client via `tsconfig.server.json` + `tsconfig.client.json`. ESLint covers the app, excluding dependencies/build artifacts and AppKit-generated declaration files. AppKit AST lint covers TypeScript source.
- Production build covers `server/server.ts` (including the offline client chunk) and `client/`.

## Live SQL validation

Both shipped queries were **described and executed live**, with DEFAULT on Starter Warehouse, workspace `7923129632668114`, UTC date bounds **[2026-11-16, 2026-12-16)**:

- `config/queries/costs.sql`: **42 aggregate result rows**, **$41.523176** daily estimated spend, **0 unpriced records**. Executes billing usage/list-price matching, all GENIE surfaces, UC Gateway inference/fees and external-spend union; numerical checksums force evaluation, not just parsing.
- `config/queries/tokens.sql`: **25 result rows** (24 detail groups + summary), **47,650,748 input** and **531,270 output** known-pair tokens. Executes the default all-scope aggregate.
- Source columns/nested structs were verified with live DESCRIBE / typeof queries on system.billing.usage, system.billing.list_prices, system.ai_gateway.usage and system.ai_gateway.external_model_spend. Genie surfaces included GENIE_CODE, GENIE_CODE_CLI and GENIE_ONE; populated Genie token counts were zero.
- A separate live count of external_model_spend for the same workspace/window returned **0**. Its branch is schema/execution validated, but **nonempty external-provider results were not exercised**. Other dates, every scope value, SQL anomaly branches and account-specific invoice reconciliation were not exhaustively validated.
- No shipped query remains unvalidated. No reference SQL, retail bundle, warehouse configuration or grants were changed.

The embedded browser also loaded the actual live AppKit UI against DEFAULT and rendered billing + Gateway token results. Mock browser smoke blanks credentials/warehouse settings, asserts no browser errors and no workspace requests; the offline client also rejects accidental backend workspace HTTP calls.

## Deployment and warnings

AppKit project validation and bundle validation pass. app.yaml / databricks.yml contain the SQL warehouse resource and production Node startup. **No Databricks App was created or deployed, and no system-table grants were issued**; the new app service principal needs the README permissions before a live deployment can query costs. This PR supplies the deployable configuration rather than provisioning a running app.

Non-blocking upstream/tooling warnings appear in the output: npm does not recognize pnpm's enable-pre-post-scripts setting; Node 26 deprecates module.register; Playwright sets FORCE_COLOR alongside NO_COLOR; the AppKit/ECharts client chunk exceeds Vite's 500 kB advisory. No check is suppressed for these warnings.

## Gate output

```text
npm warn Unknown project config "enable-pre-post-scripts". This will stop working in the next major version of npm. See `npm help npmrc` for supported config options.
npm notice run ai-cost-whatif@1.0.0 npx
npm notice run 'sh' -c set -e; pnpm install --frozen-lockfile; pnpm run typegen --wait; pnpm run typecheck; pnpm run lint; pnpm run lint:ast-grep; pnpm run test; pnpm run build; pnpm run test:smoke; pnpm run test:e2e; pnpm run validate:sql; databricks apps validate --profile DEFAULT; databricks bundle validate --profile DEFAULT
Already up to date
Done in 110ms using pnpm v11.0.8
$ tsx scripts/typegen.ts --wait

  Typegen Queries (2)
  ──────────────────────────────────────────────────
  cache HIT    costs
  cache HIT    tokens
  ──────────────────────────────────────────────────
  0 new, 2 from cache. 0.00s

Generated query types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/analytics.d.ts
Generated metric types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/metric-views.ts
Generated serving types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/serving.d.ts
Generated database types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/database.d.ts
(node:69081) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
(Use `node --trace-deprecation ...` to show where the warning was created)
$ tsc -b tsconfig.server.json && tsc -b tsconfig.client.json
$ eslint .
$ appkit lint
Scanning 23 TypeScript files...

No ast-grep lint violations found.
$ vitest run

 RUN  v4.1.9 /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app


 Test Files  2 passed (2)
      Tests  38 passed (38)
   Start at  09:54:45
   Duration  804ms (transform 40ms, setup 0ms, import 733ms, tests 8ms, environment 0ms)

$ pnpm run sync && pnpm run typegen --wait
$ appkit plugin sync --write --silent
$ tsx scripts/typegen.ts --wait

  Typegen Queries (2)
  ──────────────────────────────────────────────────
  cache HIT    costs
  cache HIT    tokens
  ──────────────────────────────────────────────────
  0 new, 2 from cache. 0.00s

Generated query types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/analytics.d.ts
Generated metric types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/metric-views.ts
Generated serving types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/serving.d.ts
Generated database types: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/shared/appkit-types/database.d.ts
(node:69316) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
(Use `node --trace-deprecation ...` to show where the warning was created)
$ pnpm run build:server && pnpm run build:client
$ tsc -b tsconfig.server.json && tsdown -c tsdown.server.config.ts
ℹ tsdown v0.20.3 powered by rolldown v1.0.0-rc.3
ℹ config file: /Users/dvannoy/dev/demo-wt-ai-cost-app/ai_cost_app/tsdown.server.config.ts
ℹ entry: server/server.ts
ℹ tsconfig: tsconfig.json
ℹ Build start
ℹ Cleaning 2 files
ℹ dist/server.js          0.58 kB │ gzip: 0.37 kB
ℹ dist/offline-client.js  0.56 kB │ gzip: 0.36 kB
ℹ 2 files, total: 1.14 kB
✔ Build complete in 12ms
$ tsc -b tsconfig.client.json && vite build --config client/vite.config.ts
rolldown-vite v7.1.14 building for production...
(node:69413) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
(Use `node --trace-deprecation ...` to show where the warning was created)
transforming...✓ 5242 modules transformed.
rendering chunks...
computing gzip size...
client/dist/index.html                      0.84 kB │ gzip:   0.39 kB
client/dist/assets/index-IFw9J_-A.css     126.14 kB │ gzip:  19.75 kB
client/dist/assets/Arrow.dom-CZ5o7pNI.js  210.82 kB │ gzip:  48.96 kB
client/dist/assets/index-BLEa4hVy.js      967.67 kB │ gzip: 316.51 kB
✓ built in 518ms
[plugin builtin:reporter]
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
$ playwright test tests/smoke.spec.ts
[WebServer] (node:69456) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ pnpm run sync && pnpm run typegen
[WebServer] (node:69476) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ appkit plugin sync --write --silent
[WebServer] (node:69499) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69506) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ tsx scripts/typegen.ts
[WebServer] (node:69531) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69537) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69537) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
[WebServer] (node:69537) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ NODE_ENV=development tsx watch --tsconfig ./tsconfig.server.json --env-file-if-exists=./.env ./server/server.ts
[WebServer] (node:69556) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69563) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69563) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
[WebServer] (node:69563) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

Running 1 test using 1 worker

(node:69576) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✓  1 tests/smoke.spec.ts:3:1 › mock AppKit boots without workspace access or browser errors (534ms)

  1 passed (4.8s)
$ playwright test
[WebServer] (node:69609) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ pnpm run sync && pnpm run typegen
[WebServer] (node:69632) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ appkit plugin sync --write --silent
[WebServer] (node:69654) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69661) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ tsx scripts/typegen.ts
[WebServer] (node:69684) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69691) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69691) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
[WebServer] (node:69691) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] $ NODE_ENV=development tsx watch --tsconfig ./tsconfig.server.json --env-file-if-exists=./.env ./server/server.ts
[WebServer] (node:69710) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69716) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:69716) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
[WebServer] (node:69716) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

Running 2 tests using 2 workers

(node:69740) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:69741) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✓  1 tests/smoke.spec.ts:3:1 › mock AppKit boots without workspace access or browser errors (561ms)
  ✓  2 tests/scenarios.spec.ts:3:1 › scenarios support overrides, multiple rows, scopes and empty results (774ms)

  2 passed (5.0s)
$ tsx scripts/validate-sql.ts
costs.sql: LIVE PASS on Starter Warehouse / DEFAULT / [2026-11-16, 2026-12-16)
[
  {
    "daily_cost_usd": "41.523176",
    "result_rows": "42",
    "unpriced_records": "0"
  }
]
tokens.sql: LIVE PASS on Starter Warehouse / DEFAULT / [2026-11-16, 2026-12-16)
[
  {
    "input_tokens": "47650748",
    "output_tokens": "531270",
    "result_rows": "25"
  }
]
(node:69786) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` instead.
(Use `node --trace-deprecation ...` to show where the warning was created)
Validating project using pnpm...
⏭️  Skipped Installing dependencies
✅ Generating types (1.1s)
✅ Running AST-grep lint (0.7s)
✅ Type checking (2.6s)
✅ Building (5.4s)
✅ Running tests (1.4s)
✅ All validation checks passed (11.2s)
Name: ai-cost-whatif
Target: default
Workspace:
  Host: https://adb-7923129632668114.14.azuredatabricks.net
  User: training@dustinvannoy.com
  Path: /Workspace/Users/training@dustinvannoy.com/.bundle/ai-cost-whatif/default

Validation OK!
```
