import { BlobNotFoundError, head } from '@vercel/blob';
import { fullExamIdPattern } from '../content/types.ts';

export const audioPrefix = 'vstep/v1/exam-audio/';
export const audioToken = () => process.env.VSTEP_BLOB_READ_WRITE_TOKEN ?? process.env.BLOB_READ_WRITE_TOKEN;
export const audioPath = (file: string) => `/api/exam-audio?file=${file}`;
export const audioMimeTypes = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg' } as const;
export type AudioExtension = keyof typeof audioMimeTypes;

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
