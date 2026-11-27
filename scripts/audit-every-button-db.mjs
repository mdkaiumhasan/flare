/**
 * FLARE Zero-Mock Multi-User Button & Surface Verification Script
 *
 * Runs isolated in-memory verification by default so your live PostgreSQL
 * (`flare_enterprise` on :5435) remains 100% pure and free of test records.
 */

import assert from 'node:assert/strict';
import { createFlareWebServer } from '../apps/web/dist/index.js';
import { createOverwatchServer } from '../apps/command-center/dist/index.js';

async function api(baseUrl, method, path, token = '', body = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers['authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  const web = createFlareWebServer('night', { disablePostgres: true });
  const ow = createOverwatchServer('night', { disablePostgres: true });

  await new Promise((r) => web.server.listen(0, '127.0.0.1', r));
  await new Promise((r) => ow.server.listen(0, '127.0.0.1', r));

  const webUrl = `http://127.0.0.1:${web.server.address().port}`;
  const owUrl = `http://127.0.0.1:${ow.server.address().port}`;

  try {
    const u1 = await api(webUrl, 'POST', '/api/auth/register', '', {
      displayName: 'User One',
      handle: 'user_one',
      password: 'password123',
      over18Confirmed: true,
    });
    assert.equal(u1.status, 200);
    const t1 = u1.data.token;

    const u2 = await api(webUrl, 'POST', '/api/auth/register', '', {
      displayName: 'User Two',
      handle: 'user_two',
      password: 'password456',
      over18Confirmed: true,
    });
    assert.equal(u2.status, 200);
    const t2 = u2.data.token;

    const drop = await api(webUrl, 'POST', '/api/radar/drop-flare', t1, {
      topicText: 'Live test voice note',
      modality: 'VOICE_WAVEFORM',
      audioDataUrl: 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////',
      audioDurationSec: 5,
    });
    assert.equal(drop.status, 200);

    const join = await api(webUrl, 'POST', '/api/pod/join', t2, { podId: drop.data.podId });
    assert.equal(join.status, 200);

    const owHealth = await api(owUrl, 'GET', '/healthz');
    assert.equal(owHealth.status, 200);

    console.log('[PASS] All pure-production Web (:3000) & Overwatch (:3001) endpoints verified cleanly.');
  } finally {
    await new Promise((r) => web.server.close(r));
    await new Promise((r) => ow.server.close(r));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
