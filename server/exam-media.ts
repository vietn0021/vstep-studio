import { BlobNotFoundError, get, head } from '@vercel/blob';
import { listeningAnnouncementText } from '../content/listening-announcements.ts';
import { fullExamIdPattern } from '../content/types.ts';

export const audioPrefix = 'vstep/v1/exam-audio/';
const builtInAudioRevision = 2;
export const builtInAudioPrefix = `vstep/v1/builtin-audio/v${builtInAudioRevision}/`;
export const builtInAnnouncementPrefix = `${builtInAudioPrefix}announcements/`;
export const builtInAudioPath = (id: string) => `/audio/${id}.mp3?v=${builtInAudioRevision}`;
export const isBuiltInAudioFile = (file: string) => /^l[1-9]\d{0,5}-p[1-3]-[1-9]\d?\.mp3(?![\s\S])/.test(file);
export const isBuiltInAnnouncementFile = (file: string) => Object.hasOwn(listeningAnnouncementText, file);
export const audioToken = () => process.env.VSTEP_BLOB_READ_WRITE_TOKEN ?? process.env.BLOB_READ_WRITE_TOKEN;
export const audioPath = (file: string) => `/api/exam-audio?file=${file}`;
export const audioMimeTypes = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' } as const;
export type AudioExtension = keyof typeof audioMimeTypes;

export async function readAudioBlob(path: string, useCache: boolean) {
  const result = await get(path, { access: 'private', token: audioToken(), useCache });
  if (!result || result.statusCode !== 200 || !result.stream) return;
  return new Response(result.stream).arrayBuffer();
}

export function audioResponse(request: Request, bytes: ArrayBuffer, extension: AudioExtension, cacheControl: string) {
  const size = bytes.byteLength;
  const headers = new Headers({
    'Content-Type': audioMimeTypes[extension], 'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes', 'Cache-Control': cacheControl,
  });
  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const from = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]));
    const to = Math.min(size - 1, match?.[1] && match[2] ? Number(match[2]) : size - 1);
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to || from >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'no-store' } });
    }
    headers.set('Content-Range', `bytes ${from}-${to}/${size}`);
    headers.set('Content-Length', String(to - from + 1));
    return new Response(request.method === 'HEAD' ? null : bytes.slice(from, to + 1), { status: 206, headers });
  }
  headers.set('Content-Length', String(size));
  return new Response(request.method === 'HEAD' ? null : bytes, { headers });
}

export function audioExtension(file: string): AudioExtension | undefined {
  const [id, suffix, extra] = file.split('.');
  if (extra === undefined && fullExamIdPattern.test(id) && Object.hasOwn(audioMimeTypes, suffix)) return suffix as AudioExtension;
}

export async function uploadedExamAudioExists(source: string) {
  const endpoint = audioPath('');
  if (!source.startsWith(endpoint)) return false;
  const file = source.slice(endpoint.length);
  if (!audioExtension(file)) return false;
  try {
    await head(audioPrefix + file, { token: audioToken() });
    return true;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return false;
    throw error;
  }
}
