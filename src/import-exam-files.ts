import type { PDFPageProxy, TextItem, TextMarkedContent } from 'pdfjs-dist/types/src/display/api.js';
import type { Worker as OcrWorker } from 'tesseract.js';

export const examFileAccept = '.pdf,.docx,.txt,.md,.markdown,.jpg,.jpeg,.png,.webp';
export type ExamFileOptions = { pageRange?: string; onProgress?: (message: string) => void; signal?: AbortSignal };
type ExtractedExamFile = { text: string; warnings: string[]; pages?: number };

const megabyte = 1024 * 1024;
const pdfPageLimit = 24;
const extractedTextLimit = 350_000;
const sourceImagePixels = 32_000_000;
const ocrImagePixels = 5_000_000;
const ocrLongestEdge = 2600;
const zipPart = 'word/document.xml';
const lowOcrConfidence = 65;

function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    const cleanup = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    work.then((result) => { cleanup(); resolve(result); }, (error: unknown) => { cleanup(); reject(error); });
    if (signal.aborted) abort();
  });
}

export function selectExamPdfPages(input: string | undefined, total: number): number[] {
  const range = input?.trim().replace(/[–—−]/g, '-');
  const selectionAdvice = `PDF có ${total} trang. Hãy chọn tối đa ${pdfPageLimit} trang mỗi lần, ví dụ 1-12.`;
  if (!range) {
    if (total > pdfPageLimit) throw new Error(selectionAdvice);
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  if (range.length > 200) throw new Error(selectionAdvice);
  const pages = new Set<number>();
  for (const section of range.split(/[;,]/)) {
    const match = /^(\d{1,7})(?:\s*-\s*(\d{1,7}))?$/.exec(section.trim());
    if (!match) throw new Error(`Phạm vi trang chưa đúng. Hãy nhập dạng 4-10 hoặc 4-10, 12. PDF có ${total} trang.`);
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || last < first || last > total) throw new Error(`Chọn trang từ 1 đến ${total} theo thứ tự tăng dần.`);
    if (last - first + 1 > pdfPageLimit) throw new Error(selectionAdvice);
    for (let page = first; page <= last; page++) pages.add(page);
    if (pages.size > pdfPageLimit) throw new Error(selectionAdvice);
  }
  return [...pages].sort((a, b) => a - b);
}

function cleanText(text: string) {
  const normalized = text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').replace(/\u00a0/g, ' ');
  // Preserve tabs and line breaks while dropping other control characters from extracted documents.
  // eslint-disable-next-line no-control-regex
  return normalized.replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/g, '').replace(/[\t ]+$/gm, '').trim();
}

function textResult(text: string, warnings: string[], pages?: number): ExtractedExamFile {
  const cleaned = cleanText(text);
  if (!cleaned) throw new Error('Chưa tìm thấy nội dung chữ. Hãy chọn trang khác hoặc thử một bản scan rõ hơn.');
  if (cleaned.length > extractedTextLimit) throw new Error('Phần chữ quá dài. Hãy chia tài liệu thành từng đề rồi nhập lại.');
  return { text: cleaned, warnings, ...(pages !== undefined && { pages }) };
}

async function extractPlainText(file: File, signal?: AbortSignal) {
  const data = new Uint8Array(await abortable(file.arrayBuffer(), signal));
  if (data[0] === 0xff && data[1] === 0xfe) return textResult(new TextDecoder('utf-16le').decode(data), []);
  if (data[0] === 0xfe && data[1] === 0xff) return textResult(new TextDecoder('utf-16be').decode(data), []);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return textResult(new TextDecoder('windows-1258').decode(data), ['Đã đọc văn bản theo bảng mã Windows-1258. Hãy kiểm tra dấu tiếng Việt.']);
  }
  return textResult(text, []);
}

async function extractDocx(file: File, signal?: AbortSignal) {
  const [{ unzipSync }, bytes] = await Promise.all([import('fflate'), abortable(file.arrayBuffer(), signal)]);
  signal?.throwIfAborted();
  let tooLarge = false;
  let matching = 0;
  let part: Uint8Array | undefined;
  try {
    part = unzipSync(new Uint8Array(bytes), {
      filter: ({ name, size, originalSize }) => {
        if (name !== zipPart || ++matching > 1) return false;
        tooLarge = originalSize > 4 * megabyte || size > 4 * megabyte;
        return !tooLarge;
      },
    })[zipPart];
  } catch (cause) {
    throw new Error('Không đọc được tệp Word. Hãy kiểm tra tệp hoặc lưu lại dưới định dạng .docx.', { cause });
  }
  if (matching > 1) throw new Error('Tệp Word có nhiều phần nội dung trùng tên. Hãy lưu lại dưới định dạng .docx.');
  if (tooLarge || (part && part.length > 4 * megabyte)) throw new Error('Phần văn bản Word lớn hơn 4 MiB. Hãy tách thành từng đề.');
  if (!part) throw new Error('Không đọc được nội dung Word. Hãy mở tài liệu và lưu dưới định dạng .docx.');
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(part);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Tài liệu Word có khai báo XML không được hỗ trợ.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const ns = doc.documentElement.namespaceURI ?? '';
  if (!['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main'].includes(ns)) {
    throw new Error('Phần nội dung Word không đúng định dạng .docx.');
  }
  const body = doc.getElementsByTagNameNS(ns, 'body')[0];
  if (!body) throw new Error('Không tìm thấy nội dung trong tài liệu Word.');
  const paragraphs = Array.from(body.getElementsByTagNameNS(ns, 'p'), (paragraph) => {
    return Array.from(paragraph.getElementsByTagNameNS(ns, '*'), (tag) => {
      for (let parent = tag.parentElement; parent && parent !== paragraph; parent = parent.parentElement) {
        if (['del', 'moveFrom', 'p'].includes(parent.localName)) return '';
      }
      switch (tag.localName) {
        case 't': return tag.textContent ?? '';
        case 'br': case 'cr': return '\n';
        case 'tab': return '\t';
        default: return '';
      }
    }).join('');
  });
  const warnings: string[] = [];
  if (body.getElementsByTagNameNS(ns, 'numPr').length) warnings.push('Word có danh sách đánh số tự động. Hãy kiểm tra và điền số câu còn thiếu.');
  if (body.getElementsByTagNameNS(ns, 'drawing').length || body.getElementsByTagNameNS(ns, 'pict').length) {
    warnings.push('Word có ảnh nhúng. Nếu câu hỏi nằm trong ảnh, hãy nhập ảnh riêng hoặc xuất Word thành PDF.');
  }
  return textResult(paragraphs.join('\n'), warnings);
}

function pdfText(items: (TextItem | TextMarkedContent)[]): string {
  const lines: string[] = [];
  let line = '';
  let previous: TextItem | undefined;
  for (const value of items) {
    if (!value || typeof value !== 'object' || !('str' in value)) continue;
    const item = value as TextItem;
    if (previous) {
      const height = Math.max(1, previous.height, item.height);
      const vertical = Math.abs(previous.transform[5] - item.transform[5]);
      if (previous.hasEOL || (line && vertical > height * 0.6)) {
        if (line.trim()) lines.push(line.trimEnd());
        if (vertical > height * 1.85) lines.push('');
        line = '';
      } else if (line && item.str && !/\s$/.test(line) && !/^\s/.test(item.str)) {
        const gap = item.transform[4] - previous.transform[4] - previous.width;
        if (gap > Math.max(0.65, height * 0.12)) line += gap > height * 1.6 ? '  ' : ' ';
      }
    }
    line += item.str;
    previous = item;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines.join('\n').trim();
}

function hasReadableText(text: string) {
  return (text.match(/\p{L}{2,}/gu)?.length ?? 0) >= 10 && (text.match(/\p{L}/gu)?.length ?? 0) >= 55
    && (text.match(/�/g)?.length ?? 0) < text.length * 0.08;
}

function canvasFor(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

function boundedScale(width: number, height: number, maximum: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error('Kích thước trang hoặc ảnh không hợp lệ.');
  return Math.min(maximum, Math.sqrt(ocrImagePixels / (width * height)), ocrLongestEdge / Math.max(width, height));
}

function createOcr(options: ExamFileOptions) {
  let loading: Promise<OcrWorker> | undefined;
  let disposed = false;
  let label = '';
  let lastPercent = -1;
  const close = () => {
    disposed = true;
    void loading?.then((worker) => worker.terminate()).catch(() => undefined);
  };

  async function load() {
    const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000);
    const [tesseract, { default: workerPath }, { default: corePath }] = await Promise.all([
      import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'),
      import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
    ]);
    signal.throwIfAborted();
    let reportFailure: (error: unknown) => void = () => {};
    const failed = new Promise<never>((_, reject) => { reportFailure = reject; });
    const started = tesseract.createWorker('eng+vie', tesseract.OEM.LSTM_ONLY, {
      workerPath, corePath, workerBlobURL: false, gzip: false,
      langPath: new URL('/ocr/v4.1.0', window.location.origin).href, cachePath: 'vstep-tessdata-fast-4.1.0',
      errorHandler: () => reportFailure(new Error('Chưa khởi động được bộ nhận dạng chữ. Hãy thử lại.')),
      logger: ({ progress, status }) => {
        if (disposed || status !== 'recognizing text') return;
        const percent = Math.floor(progress * 10) * 10;
        if (percent !== lastPercent) {
          lastPercent = percent;
          options.onProgress?.(`Đang nhận dạng ${label} ${percent}%`);
        }
      },
    });
    try {
      const worker = await abortable(Promise.race([started, failed]), signal);
      if (disposed) await worker.terminate();
      return worker;
    } catch (error) {
      void started.then((worker) => worker.terminate()).catch(() => undefined);
      if (!options.signal?.aborted && signal.aborted) throw new Error('Bộ nhận dạng chữ tải quá lâu. Hãy thử lại.', { cause: error });
      throw error;
    }
  }

  return {
    async recognize(canvas: HTMLCanvasElement, currentLabel: string) {
      label = currentLabel;
      lastPercent = -1;
      options.signal?.throwIfAborted();
      if (!loading) {
        options.onProgress?.('Đang tải bộ nhận dạng chữ Anh và Việt…');
        loading = load();
      }
      const worker = await abortable(loading, options.signal);
      const result = await abortable(worker.recognize(canvas), options.signal);
      return result.data;
    },
    close,
  };
}

async function rasterizePdfPage(page: PDFPageProxy, signal?: AbortSignal) {
  const viewport = page.getViewport({ scale: 1 });
  const scaled = page.getViewport({ scale: boundedScale(viewport.width, viewport.height, 2.75) });
  const canvas = canvasFor(scaled.width, scaled.height);
  const render = page.render({ canvas, viewport: scaled, background: 'white' });
  const abort = () => render.cancel();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    await abortable(render.promise, signal);
    return canvas;
  } catch (error) {
    canvas.width = canvas.height = 1;
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

async function extractPdf(file: File, options: ExamFileOptions) {
  const { signal, onProgress } = options;
  onProgress?.('Đang mở PDF trên thiết bị…');
  const [pdfjs, { default: workerSrc }, initial] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    abortable(file.slice(0, 128 * 1024).arrayBuffer(), signal),
  ]);
  signal?.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const transport = new pdfjs.PDFDataRangeTransport(file.size, new Uint8Array(initial), true, file.name);
  let stopped = false;
  let loadError: Error | undefined;
  transport.abort = () => { stopped = true; };
  transport.requestDataRange = (begin, end) => {
    if (stopped) return;
    void file.slice(begin, end).arrayBuffer().then((buffer) => {
      if (!stopped) transport.onDataRange(begin, new Uint8Array(buffer));
    }).catch(() => {
      if (!stopped) {
        loadError = new Error('Không đọc được dữ liệu của PDF. Hãy thử chọn lại tệp.');
        void task.destroy().catch(() => undefined);
      }
    });
  };
  const task = pdfjs.getDocument({ range: transport, rangeChunkSize: 128 * 1024, disableStream: true, disableAutoFetch: true,
    useWasm: false, canvasMaxAreaInBytes: sourceImagePixels * 4, maxImageSize: sourceImagePixels, enableXfa: false });
  const ocr = createOcr(options);
  const warnings: string[] = [];
  const abort = () => { stopped = true; ocr.close(); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const pdf = await abortable(task.promise, signal);
    const pages = selectExamPdfPages(options.pageRange, pdf.numPages);
    const result: string[] = [];
    const recognized: number[] = [];
    let textLength = 0;
    for (const [index, number] of pages.entries()) {
      signal?.throwIfAborted();
      onProgress?.(`Đang đọc trang ${number} (${index + 1}/${pages.length})…`);
      const page = await abortable(pdf.getPage(number), signal);
      try {
        let text = pdfText((await abortable(page.getTextContent(), signal)).items);
        if (!hasReadableText(text)) {
          const canvas = await rasterizePdfPage(page, signal);
          try {
            const data = await ocr.recognize(canvas, `trang ${number}`);
            if (data.text.trim().length > text.trim().length) {
              text = data.text;
              recognized.push(number);
              if (data.confidence < lowOcrConfidence) warnings.push(`Trang ${number} có chữ khó nhận dạng. Hãy kiểm tra lại số câu và phương án.`);
            }
          } finally {
            canvas.width = canvas.height = 1;
          }
        }
        if (!text.trim()) warnings.push(`Trang ${number} không có chữ nhận dạng được.`);
        result.push(text);
        textLength += text.length;
        if (textLength > extractedTextLimit) throw new Error('Phần chữ quá dài. Hãy chọn ít trang hơn cho mỗi đề.');
      } finally {
        page.cleanup();
      }
    }
    if (recognized.length) warnings.unshift(`Đã nhận dạng chữ từ trang scan ${recognized.join(', ')}. Hãy soát lại trước khi tạo đề.`);
    return textResult(result.join('\n\n'), warnings, pages.length);
  } catch (error) {
    signal?.throwIfAborted();
    if (loadError) throw loadError;
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('PDF có mật khẩu. Hãy nhập một bản PDF đã mở khóa.', { cause: error });
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    ocr.close();
    await task.destroy().catch(() => undefined);
  }
}

function imageSize(header: DataView, extension: string): [number, number] | undefined {
  const size = header.byteLength;
  if (extension === 'png' && size >= 24 && header.getUint32(0) === 0x89504e47 &&
    header.getUint32(4) === 0x0d0a1a0a && header.getUint32(12) === 0x49484452) {
    return [header.getUint32(16), header.getUint32(20)];
  }
  if ((extension === 'jpg' || extension === 'jpeg') && size >= 4 && header.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= size && header.getUint8(offset) === 0xff) {
      while (offset < size && header.getUint8(offset) === 0xff) offset++;
      if (offset + 3 > size) return;
      const marker = header.getUint8(offset++);
      if (marker === 0xd9 || marker === 0xda) return;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const segmentLength = header.getUint16(offset);
      if (segmentLength < 2 || offset + segmentLength > size) return;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && segmentLength >= 8) {
        return [header.getUint16(offset + 5), header.getUint16(offset + 3)];
      }
      offset += segmentLength;
    }
  }
  if (extension === 'webp' && size >= 25 && header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250) {
    const kind = header.getUint32(12);
    if (kind === 0x56503858 && size >= 30) {
      if (header.getUint8(20) & 0x02) throw new Error('Ảnh WebP động cần được chuyển thành ảnh tĩnh trước khi nhập.');
      const uint24 = (offset: number) => header.getUint16(offset, true) + 65536 * header.getUint8(offset + 2);
      return [1 + uint24(24), 1 + uint24(27)];
    }
    if (kind === 0x5650384c && header.getUint8(20) === 0x2f) {
      const bits = header.getUint32(21, true);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    if (kind === 0x56503820 && size >= 30 && header.getUint16(23) === 0x9d01 && header.getUint8(25) === 0x2a) {
      return [header.getUint16(26, true) & 0x3fff, header.getUint16(28, true) & 0x3fff];
    }
  }
}

async function extractImage(file: File, extension: string, options: ExamFileOptions) {
  const { signal, onProgress } = options;
  onProgress?.('Đang mở ảnh trên thiết bị…');
  const header = new DataView(await abortable(file.slice(0, megabyte).arrayBuffer(), signal));
  const size = imageSize(header, extension);
  if (!size || size.some((dimension) => dimension === 0)) throw new Error('Không đọc được kích thước ảnh. Hãy lưu lại dưới dạng JPG, PNG hoặc WebP.');
  if (size[0] * size[1] > sourceImagePixels) throw new Error('Ảnh lớn hơn 32 megapixel. Hãy thu nhỏ hoặc cắt thành từng trang.');

  signal?.throwIfAborted();
  const url = URL.createObjectURL(file);
  const ocr = createOcr(options);
  let canvas: HTMLCanvasElement | undefined;
  try {
    const image = new Image();
    image.src = url;
    await abortable(image.decode(), signal);
    const scale = boundedScale(image.naturalWidth, image.naturalHeight, 2);
    canvas = canvasFor(image.naturalWidth * scale, image.naturalHeight * scale);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Trình duyệt không thể mở ảnh để nhận dạng.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = await ocr.recognize(canvas, 'ảnh');
    const warnings = ['Đã nhận dạng chữ từ ảnh. Hãy soát lại số câu, phương án và dấu tiếng Việt.'];
    if (data.confidence < lowOcrConfidence) warnings.push('Ảnh có chữ khó đọc. Nếu nhiều chỗ sai, hãy thử ảnh rõ hơn.');
    return textResult(data.text, warnings);
  } finally {
    URL.revokeObjectURL(url);
    if (canvas) canvas.width = canvas.height = 1;
    ocr.close();
  }
}

export async function extractExamFile(file: File, options: ExamFileOptions = {}): Promise<ExtractedExamFile> {
  options.signal?.throwIfAborted();
  if (file.size === 0) throw new Error('Tệp này rỗng. Hãy chọn một tệp có nội dung.');
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const limit = extension === 'pdf' ? 180 : extension === 'docx' ? 30 :
    ['txt', 'md', 'markdown'].includes(extension) ? 5 : ['jpg', 'jpeg', 'png', 'webp'].includes(extension) ? 25 : 0;
  if (!limit) throw new Error('Hãy chọn PDF, Word (.docx), TXT, Markdown hoặc ảnh JPG, PNG, WebP.');
  if (file.size > limit * megabyte) throw new Error(`Tệp ${extension.toUpperCase()} vượt quá ${limit} MiB. Hãy chọn một tệp nhỏ hơn.`);
  if (extension === 'pdf') return extractPdf(file, options);
  if (extension === 'docx') {
    options.onProgress?.('Đang đọc tài liệu Word trên thiết bị…');
    return extractDocx(file, options.signal);
  }
  if (['txt', 'md', 'markdown'].includes(extension)) {
    options.onProgress?.('Đang đọc tệp văn bản trên thiết bị…');
    return extractPlainText(file, options.signal);
  }
  return extractImage(file, extension, options);
}
