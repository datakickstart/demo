import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const parameters: Record<string, string> = {
  workspaceId: "'7923129632668114'",
  start_date: "DATE '2026-11-16'",
  end_date: "DATE '2026-12-16'",
  scope_type: "'all'",
  scope_value: "''",
};
for (const key of ['costs', 'tokens']) {
  const source = readFileSync('config/queries/' + key + '.sql', 'utf8');
  const bound = source.replace(/:([A-Za-z_]\w*)/g, (_match, name: string) => {
    if (!(name in parameters)) throw new Error('Unknown validation parameter: ' + name);
    return parameters[name];
  });
  const checks =
    key === 'costs'
      ? "sum(CASE WHEN dimension = 'daily' THEN cost_usd END) AS daily_cost_usd, sum(CASE WHEN dimension = 'daily' THEN unpriced END) AS unpriced_records"
      : "sum(CASE WHEN kind = 'summary' THEN input_tokens END) AS input_tokens, sum(CASE WHEN kind = 'summary' THEN output_tokens END) AS output_tokens";
  const statement = 'SELECT count(*) AS result_rows, ' + checks + ' FROM (' + bound + ') validated';
  const result = spawnSync(
    'databricks',
    ['experimental', 'aitools', 'tools', 'query', statement, '--profile', 'DEFAULT'],
    {
      encoding: 'utf8',
      env: { ...process.env, DATABRICKS_WAREHOUSE_ID: '14544c3680a3b80a' },
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0 || !result.stdout.trim().startsWith('[')) {
    throw new Error(key + ' live validation failed: ' + result.stdout + result.stderr);
  }
  const rows: unknown = JSON.parse(result.stdout);
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Unexpected validation response');
  console.log(key + '.sql: LIVE PASS on Starter Warehouse / DEFAULT / [2026-11-16, 2026-12-16)');
  console.log(result.stdout.trim());
}
