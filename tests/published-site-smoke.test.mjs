import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPublishedSite } from '../scripts/smoke-test-published-site.mjs';

const manifest = { gameVersion: '1.0.0', buildId: 'a1b2c3d4', saveFormatVersion: 1 };
const html = '<meta name="miniblocos-build-id" content="a1b2c3d4"><meta name="miniblocos-save-format" content="1"><link rel="stylesheet" href="game.1122aabb.css"><script>var FILES=[{u:"loader.js"},{u:"game.3344ccdd.js"}]</script>';
function mockFetch(overrides = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const key = String(url).split('/').pop();
    const status = overrides[key] ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => manifest,
      text: async () => html
    };
  };
  return { fetchImpl, calls };
}

test('confirma manifesto, HTML e respostas HEAD dos dois bundles', async () => {
  const { fetchImpl, calls } = mockFetch();
  const result = await inspectPublishedSite('https://example.test/Mini-Blocos/', fetchImpl);
  assert.equal(result.buildId, manifest.buildId);
  assert.deepEqual(result.assets, ['game.1122aabb.css', 'game.3344ccdd.js']);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.slice(2).map(call => call.options.method), ['HEAD', 'HEAD']);
  assert.ok(calls.every(call => call.options.cache === 'no-store'));
});

test('rejeita bundle CSS ausente', async () => {
  const { fetchImpl } = mockFetch({ 'game.1122aabb.css': 404 });
  await assert.rejects(inspectPublishedSite('https://example.test/Mini-Blocos/', fetchImpl), /HTTP 404/);
});

test('rejeita manifesto e HTML com builds diferentes', async () => {
  const { fetchImpl } = mockFetch();
  const inconsistentFetch = async (url, options) => {
    const response = await fetchImpl(url, options);
    if (String(url).endsWith('index.html')) {
      response.text = async () => html.replace('a1b2c3d4', 'deadbeef');
    }
    return response;
  };
  await assert.rejects(inspectPublishedSite('https://example.test/Mini-Blocos/', inconsistentFetch), /versões diferentes/);
});
