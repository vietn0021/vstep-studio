import assert from 'node:assert/strict';
import test from 'node:test';
import { createExamAudioHandler } from '../api/exam-audio.ts';
import type { AccountUser } from '../content/account.ts';

const base = 'http://localhost/api/exam-audio';
const bytes = new TextEncoder().encode('RIFFwav!WAVEpayload');
const request = (role?: string, data: Uint8Array<ArrayBuffer> = bytes, origin = 'http://localhost') => new Request(base, {
  method: 'POST', headers: { 'Content-Type': 'audio/wav', origin, ...(role && { 'x-test-role': role }) }, body: data,
});
const session = async (incoming: Request) => {
  const role = incoming.headers.get('x-test-role') as AccountUser['role'];
  return role ? { id: 'test', username: 'test', role } : null;
};

test('validates the upload at the server and serves seekable audio only after publication or to staff', async () => {
  const stored = new Map<string, ArrayBuffer>();
  const published = new Set<string>();
  const api = createExamAudioHandler({
    session,
    isPublished: async (path) => published.has(path),
    read: async (file) => stored.get(file),
    write: async (file, content) => { stored.set(file, content); },
  });
  assert.equal((await api.fetch(request())).status, 401);
  assert.equal((await api.fetch(request('learner'))).status, 403);
  assert.equal((await api.fetch(request('editor', bytes, 'https://elsewhere.example'))).status, 403);
  assert.equal((await api.fetch(request('admin', new Uint8Array(40)))).status, 422);
  const upload = await api.fetch(request('editor'));
  assert.equal(upload.status, 201);
  const { url } = await upload.json();
  const file = new URL(url, base);
  assert.equal((await api.fetch(new Request(file))).status, 404);
  assert.equal((await api.fetch(new Request(file, { headers: { 'x-test-role': 'editor' } }))).status, 200);
  published.add(url);
  const partial = await api.fetch(new Request(file, { headers: { range: 'bytes=3-8' } }));
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 3-8/${bytes.length}`);
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), bytes.slice(3, 9));
  assert.equal((await api.fetch(new Request(file, { headers: { range: `bytes=${bytes.length}-` } }))).status, 416);
  assert.equal((await api.fetch(new Request(new URL('?file=..%2Fprivate.wav', base)))).status, 404);
});
