import { createApp, analytics, server } from '@databricks/appkit';
import { offlineClient } from './offline-client';

const mock = process.env.MOCK_DATA === '1';

createApp({
  client: mock ? offlineClient() : undefined,
  disableInternalTelemetry: mock,
  plugins: mock ? [server()] : [analytics(), server()],
  onPluginsReady(appkit) {
    appkit.server.extend((app) => {
      app.get('/api/runtime', (_request, response) => response.json({ mock }));
    });
  },
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
