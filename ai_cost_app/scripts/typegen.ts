import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

if (process.env.MOCK_DATA === '1') {
  if (!existsSync('shared/appkit-types/analytics.d.ts'))
    throw new Error('Committed query types are required in mock mode.');
  console.log('Mock mode: using committed analytics types; no workspace connection.');
} else {
  const result = spawnSync('appkit', ['generate-types', ...process.argv.slice(2)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
