import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuiltInAudioHandler } from '../api/builtin-audio.ts';
import { builtInAnnouncementPrefix, builtInAudioPrefix } from '../server/exam-media.ts';

const bytes = new Uint8Array([2, 3, 5, 7, 11, 13, 17]);
const url = 'https://vstep.example/api/builtin-audio?file=l40-p3-2.mp3';

test('serves a public built-in clip with its original bytes, byte ranges and HEAD support', async () => {
  const api = createBuiltInAudioHandler(async (path) => path === `${builtInAudioPrefix}l40-p3-2.mp3` ? bytes.buffer : undefined);
  const full = await api.fetch(new Request(url));
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'audio/mpeg');
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal(full.headers.get('cache-control'), 'private, max-age=86400');
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), bytes);
  const head = await api.fetch(new Request(url, { method: 'HEAD' }));
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal(head.body, null);
  for (const [range, expected, contentRange] of [
    ['bytes=2-4', bytes.slice(2, 5), 'bytes 2-4/7'],
    ['bytes=-2', bytes.slice(-2), 'bytes 5-6/7'],
    ['bytes=4-', bytes.slice(4), 'bytes 4-6/7'],
  ] as const) {
    const partial = await api.fetch(new Request(url, { headers: { range } }));
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), contentRange);
    assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), expected);
  }
  for (const range of ['bytes=-', 'bytes=7-', 'bytes=8-', 'bytes=1-2,4-6', 'bytes=4-3']) {
    assert.equal((await api.fetch(new Request(url, { headers: { range } }))).status, 416);
  }
});

test('serves a known listening announcement from the announcement prefix', async () => {
  const file = 'announcement-9-12.mp3';
  const api = createBuiltInAudioHandler(async (path) => {
    assert.equal(path, builtInAnnouncementPrefix + file);
    return bytes.buffer;
  });
  const cueUrl = `https://vstep.example/api/builtin-audio?file=${file}`;
  const response = await api.fetch(new Request(cueUrl, { headers: { range: 'bytes=0-1' } }));
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'audio/mpeg');
  assert.equal(response.headers.get('content-range'), 'bytes 0-1/7');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes.slice(0, 2));
});

test('restricts built-in audio lookups to built-in filenames and keeps errors uncached', async () => {
  let reads = 0;
  const api = createBuiltInAudioHandler(async () => { reads++; });
  for (const invalid of ['../exam-audio/abc.mp3', 'l40-p3-2.mp3\n', '26b5a8ca-3ef2-4311-978e-0befcbd007fc.mp3', 'l40-p4-1.mp3',
    'announcement-9-13.mp3', 'announcement-09-12.mp3', 'announcements/announcement-9-12.mp3']) {
    const response = await api.fetch(new Request(`https://vstep.example/api/builtin-audio?file=${encodeURIComponent(invalid)}`));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await api.fetch(new Request(url, { method: 'POST' }))).status, 405);
  assert.equal(reads, 0);
  assert.equal((await api.fetch(new Request(url))).status, 404);
  const broken = createBuiltInAudioHandler(async () => { throw new Error('unavailable'); });
  assert.equal((await broken.fetch(new Request(url))).status, 503);
});
