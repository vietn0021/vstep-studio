import { randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { isAccountOriginAllowed, readSession } from '../server/accounts.ts';
import { audioExtension, audioMimeTypes, audioPath, audioPrefix, audioResponse, audioToken, readAudioBlob, type AudioExtension } from '../server/exam-media.ts';
import { isPublishedExamAudio } from '../server/exam-store.ts';

export const audioUploadLimit = 3_500_000;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
const readAudio = (file: string) => readAudioBlob(audioPrefix + file, false);

function matchesAudio(bytes: Uint8Array, extension: AudioExtension) {
  const has = (text: string, offset = 0) => [...text].every((char, i) => bytes[offset + i] === char.charCodeAt(0));
  if (bytes.length < 12) return false;
  switch (extension) {
    case 'mp3': return has('ID3') || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0);
    case 'wav': return has('RIFF') && has('WAVE', 8);
    case 'm4a': return has('ftyp', 4);
    case 'ogg': return has('OggS');
  }
}

export function createExamAudioHandler({
  session = readSession, isPublished = isPublishedExamAudio, read = readAudio,
  write = async (file: string, content: ArrayBuffer, mime: string) => {
    await put(audioPrefix + file, content, { access: 'private', token: audioToken(), contentType: mime, addRandomSuffix: false });
  },
} = {}) {
  return {
    async fetch(request: Request) {
      try {
        if (request.method === 'POST') {
          if (!isAccountOriginAllowed(request)) return fail('Yêu cầu không đến từ trang luyện thi.', 403);
          const user = await session(request);
          if (!user || !['admin', 'editor'].includes(user.role ?? '')) return fail('Bạn cần quyền quản trị đề để tải âm thanh.', user ? 403 : 401);
          const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
          const extension = (Object.keys(audioMimeTypes) as AudioExtension[]).find((key) => audioMimeTypes[key] === mime);
          if (!extension) return fail('Chọn tệp MP3, WAV, M4A hoặc OGG.', 415);
          if (Number(request.headers.get('content-length')) > audioUploadLimit) return fail('Mỗi tệp âm thanh tối đa 3,5 MB.', 413);
          const bytes = await request.arrayBuffer();
          if (bytes.byteLength > audioUploadLimit) return fail('Mỗi tệp âm thanh tối đa 3,5 MB.', 413);
          if (!matchesAudio(new Uint8Array(bytes), extension)) return fail('Nội dung tệp âm thanh không khớp với định dạng.', 422);
          const file = `${randomUUID()}.${extension}`;
          await write(file, bytes, audioMimeTypes[extension]);
          return Response.json({ url: audioPath(file) }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD, POST' } });
        const file = new URL(request.url).searchParams.get('file') ?? '';
        const extension = audioExtension(file);
        if (!extension) return fail('Không tìm thấy tệp âm thanh.', 404);
        const published = await isPublished(audioPath(file));
        if (!published && !['admin', 'editor'].includes((await session(request))?.role ?? '')) return fail('Không tìm thấy tệp âm thanh.', 404);
        const bytes = await read(file);
        if (!bytes) return fail('Không tìm thấy tệp âm thanh.', 404);
        return audioResponse(request, bytes, extension, published ? 'public, max-age=3600' : 'private, no-store');
      } catch {
        return fail('Chưa thể kết nối đến kho âm thanh.', 503);
      }
    },
  };
}

export default createExamAudioHandler();
