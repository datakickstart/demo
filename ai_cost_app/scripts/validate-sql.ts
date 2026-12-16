import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    profile: { type: 'string', default: process.env.DATABRICKS_CONFIG_PROFILE ?? 'DEFAULT' },
    host: { type: 'string', default: process.env.DATABRICKS_HOST },
    'warehouse-id': { type: 'string', default: process.env.DATABRICKS_WAREHOUSE_ID },
    'workspace-id': { type: 'string', default: process.env.DATABRICKS_WORKSPACE_ID },
    start: { type: 'string', default: '2026-11-16' },
    end: { type: 'string', default: '2026-12-16' },
  },
});
if (!values.host || !values['warehouse-id'] || !values['workspace-id'])
  throw new Error(
    'Set DATABRICKS_HOST, DATABRICKS_WAREHOUSE_ID and DATABRICKS_WORKSPACE_ID (or pass --host, --warehouse-id, --workspace-id).'
  );
const literal = (value: string) => "'" + value.replace(/'/g, "''") + "'";
const parameters: Record<string, string> = {
  workspaceId: literal(values['workspace-id']),
  start_date: 'DATE ' + literal(values.start),
  end_date: 'DATE ' + literal(values.end),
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
    ['experimental', 'aitools', 'tools', 'query', statement, '--profile', values.profile],
    {
      encoding: 'utf8',
      env: { ...process.env, DATABRICKS_HOST: values.host, DATABRICKS_WAREHOUSE_ID: values['warehouse-id'] },
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0 || !result.stdout.trim().startsWith('[')) {
    throw new Error(key + ' live validation failed: ' + result.stdout + result.stderr);
  }
  const rows: unknown = JSON.parse(result.stdout);
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('Unexpected validation response');
  console.log(key + '.sql: LIVE PASS / ' + values.profile + ' / [' + values.start + ', ' + values.end + ')');
  console.log(result.stdout.trim());
  if (key === 'costs') {
    const surfaces = spawnSync(
      'databricks',
      [
        'experimental',
        'aitools',
        'tools',
        'query',
        'SELECT genie_surface, sum(free_dbus) AS free_dbus, sum(paid_dbus) AS paid_dbus, sum(cost_usd) AS billed_usd, sum(unpriced) AS unpriced FROM (' +
          bound +
          ") validated WHERE dimension = 'daily' AND product = 'Genie' GROUP BY genie_surface ORDER BY genie_surface",
        '--profile',
        values.profile,
      ],
      {
        encoding: 'utf8',
        env: { ...process.env, DATABRICKS_HOST: values.host, DATABRICKS_WAREHOUSE_ID: values['warehouse-id'] },
      }
    );
    if (surfaces.error) throw surfaces.error;
    if (surfaces.status !== 0 || !surfaces.stdout.trim().startsWith('['))
      throw new Error('Genie surface validation failed: ' + surfaces.stdout + surfaces.stderr);
    console.log('Genie surfaces (billed dollars, no token estimates):');
    console.log(surfaces.stdout.trim());
  }
}
