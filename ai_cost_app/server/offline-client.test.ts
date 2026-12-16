import { afterEach, describe, expect, it } from 'vitest';
import { offlineClient } from './offline-client';

const previousWorkspace = process.env.DATABRICKS_WORKSPACE_ID;
afterEach(() => {
  if (previousWorkspace === undefined) delete process.env.DATABRICKS_WORKSPACE_ID;
  else process.env.DATABRICKS_WORKSPACE_ID = previousWorkspace;
});

describe('offline sample identity', () => {
  it('supplies only a local sample identity without workspace authentication', async () => {
    const client = offlineClient();
    expect(await client.currentUser.me()).toMatchObject({ id: 'offline-sample-user' });
    expect(client.config.host).toBe('http://127.0.0.1');
    expect(process.env.DATABRICKS_WORKSPACE_ID).toBe('offline-sample-workspace');
  });
  it('rejects any accidental workspace HTTP request', () => {
    const client = offlineClient();
    expect(() =>
      client.apiClient.request({ path: '/unexpected', method: 'GET', headers: new Headers(), raw: false, query: {} })
    ).toThrow('forbids workspace HTTP');
  });
});
