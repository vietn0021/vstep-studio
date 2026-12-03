import { audioResponse, builtInAudioPrefix, isBuiltInAudioFile, readAudioBlob } from '../server/exam-media.ts';

const readClip = (file: string) => readAudioBlob(builtInAudioPrefix + file, true);
const noStore = { 'Cache-Control': 'no-store' };
// Cache in the browser so Vercel forwards Range requests to the handler.
const browserCache = 'private, max-age=86400';

export function createBuiltInAudioHandler(read = readClip) {
  return {
    async fetch(request: Request) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD', ...noStore } });
      const file = new URL(request.url).searchParams.get('file') ?? '';
      if (!isBuiltInAudioFile(file)) return new Response(null, { status: 404, headers: noStore });
      try {
        const bytes = await read(file);
        return bytes ? audioResponse(request, bytes, 'mp3', browserCache) : new Response(null, { status: 404, headers: noStore });
      } catch {
        return new Response(null, { status: 503, headers: noStore });
      }
    },
  };
}

export default createBuiltInAudioHandler();
