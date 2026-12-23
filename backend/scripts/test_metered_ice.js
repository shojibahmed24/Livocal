import assert from 'node:assert/strict';
import { createMeteredIceService } from '../services/turn/metered_ice.js';

{
  let clock = 1_000_000;
  let calls = 0;
  const urls = [];
  const service = createMeteredIceService({
    apiKey: 'key with/slash',
    domain: 'https://turn.example/',
    now: () => clock,
    fetchImpl: async (url, options) => {
      calls += 1;
      urls.push(url);
      assert.ok(options.signal instanceof AbortSignal);
      return {
        ok: true,
        status: 200,
        async json() {
          return [{ urls: ['turn:turn.example'], username: 'u', credential: 'c' }];
        },
      };
    },
  });
  const first = await service.fetchMeteredIceServers();
  assert.equal(calls, 1);
  assert.equal(
    urls[0],
    'https://turn.example/api/v1/turn/credentials?apiKey=key%20with%2Fslash'
  );
  assert.equal(first.length, 1);
  assert.equal(await service.fetchMeteredIceServers(), first);
  assert.equal(calls, 1);
  clock += 599_999;
  await service.fetchMeteredIceServers();
  assert.equal(calls, 1);
  clock += 1;
  await service.fetchMeteredIceServers();
  assert.equal(calls, 2);
}

{
  const service = createMeteredIceService({
    apiKey: 'key',
    domain: 'turn.example',
    fetchImpl: async () => ({ ok: false, status: 403 }),
  });
  await assert.rejects(
    () => service.fetchMeteredIceServers(),
    /Metered HTTP 403/
  );
}

{
  let responseList = [];
  const service = createMeteredIceService({
    apiKey: 'key',
    domain: 'turn.example',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return responseList;
      },
    }),
  });
  await assert.rejects(
    () => service.fetchMeteredIceServers(),
    /Metered returned no TURN servers/
  );
  responseList = [{ urls: ['turn:x'] }];
  const list = await service.fetchMeteredIceServers();
  assert.equal(list[0].urls[0], 'turn:x');
}

{
  const service = createMeteredIceService({
    apiKey: 'key',
    domain: 'turn.example',
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  await assert.rejects(() => service.fetchMeteredIceServers(), /network down/);
}

console.log('metered ICE checks passed');
