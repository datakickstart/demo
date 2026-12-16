import { createWorkspaceClient } from '@databricks/appkit';

export function offlineClient() {
  process.env.DATABRICKS_WORKSPACE_ID = 'offline-sample-workspace';
  const client = createWorkspaceClient({ host: 'http://127.0.0.1', token: 'offline-sample-only' });
  client.currentUser.me = () => Promise.resolve({ id: 'offline-sample-user', userName: 'Sample mode' });
  client.apiClient.request = () => {
    throw new Error('Mock mode forbids workspace HTTP calls.');
  };
  return client;
}
