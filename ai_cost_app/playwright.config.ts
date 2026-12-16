import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { baseURL: 'http://127.0.0.1:8017', screenshot: 'only-on-failure' },
  webServer: {
    command: 'pnpm run dev',
    url: 'http://127.0.0.1:8017/health',
    reuseExistingServer: false,
    timeout: 90_000,
    env: {
      MOCK_DATA: '1',
      DATABRICKS_APP_PORT: '8017',
      FLASK_RUN_HOST: '127.0.0.1',
      DATABRICKS_CONFIG_PROFILE: '',
      DATABRICKS_HOST: '',
      DATABRICKS_WAREHOUSE_ID: '',
      DATABRICKS_TOKEN: '',
      DATABRICKS_CLIENT_ID: '',
      DATABRICKS_CLIENT_SECRET: '',
    },
  },
});
