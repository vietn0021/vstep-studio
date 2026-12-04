import react from '@vitejs/plugin-react';
import { defineConfig, type Connect, type ProxyOptions } from 'vite';
import account from './api/account.ts';
import adminAccounts from './api/admin-accounts.ts';
import adminExams from './api/admin-exams.ts';
import builtInAudio from './api/builtin-audio.ts';
import examAudio, { audioUploadLimit } from './api/exam-audio.ts';
import examImport, { examImportRequestLimit } from './api/exam-import.ts';
import study from './api/study.ts';
import { adminExamRequestLimit } from './content/admin-exams.ts';

const assetProxy: Record<string, ProxyOptions> = {
  '^/audio/(?:l[1-9]\\d{0,5}-p[1-3]-[1-9]\\d?|announcement-[1-9]\\d?-[1-9]\\d?)\\.mp3(?:\\?.*)?$': {
    target: 'https://vstep-studio.vercel.app',
    changeOrigin: true,
    // Built-in clips are public; avoid sending local development credentials upstream.
    configure(proxy) {
      proxy.on('proxyReq', (request) => { request.removeHeader('cookie'); request.removeHeader('authorization'); });
    },
  },
  '^/pronunciation/zipa-q4\\.onnx$': {
    target: 'https://pronunciada-demo.cada-develop.workers.dev',
    changeOrigin: true,
    rewrite: () => '/models/model.onnx',
  },
};

const handleApi = (path: string, api: { fetch(request: Request): Promise<Response> }, limit = 60_000): Connect.NextHandleFunction => async (req, res) => {
  const method = req.method || 'GET';
  const chunks: Uint8Array[] = [];
  if (method === 'POST') {
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) {
        res.writeHead(413, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Dữ liệu gửi lên vượt giới hạn.' }));
        return;
      }
      chunks.push(chunk);
    }
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(key, value);
    else value?.forEach((entry) => headers.append(key, entry));
  }
  const request = new Request(`http://${req.headers.host ?? 'localhost'}${path}${req.url?.replace(/^[^?]*/, '') || ''}`, {
    method,
    headers,
    body: method === 'POST' ? Buffer.concat(chunks) : undefined,
  });
  const response = await api.fetch(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
};

const configureApi = (server: { middlewares: Connect.Server }) => {
  server.middlewares.use('/api/study', handleApi('/api/study', study));
  server.middlewares.use('/api/account', handleApi('/api/account', account));
  server.middlewares.use('/api/admin-accounts', handleApi('/api/admin-accounts', adminAccounts));
  server.middlewares.use('/api/admin-exams', handleApi('/api/admin-exams', adminExams, adminExamRequestLimit));
  server.middlewares.use('/api/builtin-audio', handleApi('/api/builtin-audio', builtInAudio));
  server.middlewares.use('/api/exam-audio', handleApi('/api/exam-audio', examAudio, audioUploadLimit));
  server.middlewares.use('/api/exam-import', handleApi('/api/exam-import', examImport, examImportRequestLimit));
};

export default defineConfig({
  server: { proxy: assetProxy },
  preview: { proxy: assetProxy },
  worker: { format: 'es' },
  plugins: [react(), {
    name: 'vstep-study-api',
    configureServer: configureApi,
    configurePreviewServer: configureApi,
  }],
});
