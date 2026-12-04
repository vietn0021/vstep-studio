import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { get, list, put } from '@vercel/blob';
import { examCatalog } from '../content/exams.ts';
import { listeningAnnouncementText } from '../content/listening-announcements.ts';
import { getListening } from '../content/listening.ts';
import { audioToken, builtInAnnouncementPrefix, builtInAudioPrefix, isBuiltInAudioFile } from '../server/exam-media.ts';

const announcements = process.argv[2] === '--announcements';
const directory = process.argv[announcements ? 3 : 2] ?? (announcements ? 'public/audio/announcements' : 'public/audio');
const prefix = announcements ? builtInAnnouncementPrefix : builtInAudioPrefix;
const token = audioToken();
if (!token && !(process.env.BLOB_STORE_ID && process.env.VERCEL_OIDC_TOKEN)) throw new Error('Configure the destination Vercel Blob store first.');

const files = announcements ? Object.keys(listeningAnnouncementText)
  : examCatalog.flatMap(({ id }) => getListening(id).flatMap((group) => group.audio ? [] : [`${group.id}.mp3`]));
const onDisk = (await readdir(directory, { withFileTypes: true })).filter((entry) => entry.isFile() && entry.name.endsWith('.mp3')).map(({ name }) => name);
const expected = new Set(files);
if (!files.length || expected.size !== files.length || onDisk.length !== files.length || onDisk.some((file) => !expected.has(file) || (!announcements && !isBuiltInAudioFile(file)))) {
  throw new Error(announcements ? 'The MP3 files do not match the complete set of listening announcements.' : 'The MP3 files do not match the complete built-in listening bank.');
}

const existing = new Set<string>();
let cursor: string | undefined;
do {
  const page = await list({ prefix, limit: 1000, cursor, token });
  page.blobs.forEach(({ pathname }) => existing.add(pathname));
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
let verified = 0;
let uploaded = 0;
const failures: string[] = [];

async function copy(file: string) {
  const key = prefix + file;
  const original = await readFile(join(directory, file));
  const expectedHash = sha256(original);
  let present = existing.has(key);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      if (!present) {
        try {
          await put(key, original, { access: 'private', token, contentType: 'audio/mpeg', addRandomSuffix: false, allowOverwrite: false });
          uploaded++;
          present = true;
        } catch {
          // A concurrent or interrupted run may already have written the same bytes.
        }
      }
      const remote = await get(key, { access: 'private', token, useCache: false, headers: { 'accept-encoding': 'identity' } });
      if (!remote || remote.statusCode !== 200 || !remote.stream) throw new Error('Object is unavailable');
      if (remote.blob.contentType !== 'audio/mpeg' || sha256(new Uint8Array(await new Response(remote.stream).arrayBuffer())) !== expectedHash) {
        failures.push(`${file} (existing object differs)`);
        return;
      }
      verified++;
      if (verified % 70 === 0 || verified === files.length) console.log(`Verified ${verified}/${files.length} MP3s by SHA-256`);
      return;
    } catch {
      if (attempt < 3) await delay(250 * (attempt + 1));
    }
  }
  failures.push(`${file} (unable to read or write)`);
}

await Promise.all(Array.from({ length: 8 }, async (_, worker) => {
  for (let index = worker; index < files.length; index += 8) await copy(files[index]);
}));

if (failures.length) {
  console.error(`Verification failed for ${failures.length} file(s).`, failures.slice(0, 15).join(', '));
  process.exitCode = 1;
} else console.log(`Ready: ${verified} verified and ${uploaded} newly copied into ${prefix}`);
