// The key pool (src/keys.js): which keys Cavalry and Infantry use, and the shared-limit test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HIERIES_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hieries-keys-'));
process.env.HIERIES_RATE_LEDGER = '0'; // in-memory counts, so _reset() starts each case from zero
const { agentKeys, poolProviders, testKeys } = await import('../src/keys.js');
const rl = await import('../src/ratelimit.js');

const nv = (id, apiKey) => ({ id, type: 'nvidia', apiKey, rpm: 40, baseUrl: 'http://x/v1', defaultModel: 'm' });
const providers = { nvidia: nv('nvidia', 'k-main'), 'nvidia-a': nv('nvidia-a', 'k-a'), 'nvidia-b': nv('nvidia-b', 'k-b'), groq: { id: 'groq', type: 'groq', apiKey: 'g' } };

test('no pool unless keyPool lists two or more NVIDIA keys; a shared result turns it off', () => {
  assert.deepEqual(poolProviders(providers, {}), []);
  assert.deepEqual(poolProviders(providers, { keyPool: ['nvidia', 'groq', 'missing'] }).map((p) => p.id), ['nvidia']);
  assert.equal(poolProviders(providers, { keyPool: ['nvidia', 'nvidia-a'], keyPoolShared: true }).length, 0);
  const args = { provider: providers.nvidia, providers, priority: 2, mainKey: 'k-main', fallbackKeys: ['k-main'] };
  assert.deepEqual(agentKeys({ ...args, settings: { keyPool: ['nvidia'] } }), ['k-main']);
});

test('the main session keeps its key; agents go to the pooled key with the most room', () => {
  rl._reset();
  const settings = { keyPool: ['nvidia', 'nvidia-a', 'nvidia-b'] };
  const base = { provider: providers.nvidia, providers, settings, mainKey: 'k-main', fallbackKeys: ['k-main', 'k-a', 'k-b'] };
  assert.deepEqual(agentKeys({ ...base, priority: 0 }), ['k-main', 'k-a', 'k-b']);
  // Use up some of k-a's minute: k-b now has more room.
  for (let i = 0; i < 5; i++) rl.acquire({ ...providers.nvidia, apiKey: 'k-a' }, 'k-a');
  assert.deepEqual(agentKeys({ ...base, priority: 2 }), ['k-b', 'k-a', 'k-main']);
  // Other providers are never pooled.
  assert.deepEqual(agentKeys({ ...base, provider: providers.groq, priority: 2, fallbackKeys: ['g'] }), ['g']);
});

test('testKeys tells separate, shared and inconclusive apart', async () => {
  const a = { ...nv('nvidia', 'ka'), rpm: 3 };
  const b = nv('nvidia-a', 'kb');
  const run = async (onB, overA = 429) => {
    rl._reset();
    let n = 0;
    return testKeys(a, b, { send: async (p) => (p === b ? onB : ++n > 3 ? overA : 200) });
  };
  assert.equal((await run(200)).verdict, 'separate');
  assert.equal((await run(429)).verdict, 'shared');
  assert.equal((await run(200, 200)).verdict, 'inconclusive');
  assert.equal((await run(200)).requests, 5);
});
