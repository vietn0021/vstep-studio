import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync } from 'fflate';
import { extractExamFile, selectExamPdfPages } from '../src/import-exam-files.ts';

test('PDF ranges select distinct sorted pages and limit multi-page work', () => {
  assert.deepEqual(selectExamPdfPages(undefined, 4), [1, 2, 3, 4]);
  assert.deepEqual(selectExamPdfPages('5–8, 4; 6', 301), [4, 5, 6, 7, 8]);
  assert.throws(() => selectExamPdfPages(undefined, 301), /PDF có 301 trang/);
  assert.throws(() => selectExamPdfPages('1-25', 301), /tối đa 24 trang/);
  assert.throws(() => selectExamPdfPages('301-302', 301), /1 đến 301/);
  assert.throws(() => selectExamPdfPages('bad range', 301), /chưa đúng/);
});

test('local plain text removes BOM and respects Unicode, page breaks and cancellation', async () => {
  const source = new File(['\uFEFFREADING\r\nCâu hỏi 1\fA. Answer'], 'practice.TXT');
  assert.deepEqual(await extractExamFile(source), { text: 'READING\nCâu hỏi 1\n\nA. Answer', warnings: [] });
  const bytes = Uint8Array.from([255, 254, 65, 0, 46, 0]);
  assert.equal((await extractExamFile(new File([bytes], 'utf16.md'))).text, 'A.');
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(extractExamFile(source, { signal: abort.signal }), { name: 'AbortError' });
});

test('bounds potentially oversized files before decoding their document or image data', async () => {
  const archive = zipSync({ 'word/document.xml': new Uint8Array(4 * 1024 * 1024 + 1) });
  await assert.rejects(extractExamFile(new File([archive], 'oversized.docx')), /4 MiB/);
  await assert.rejects(extractExamFile(new File(['broken'], 'invalid.docx')), /Không đọc được tệp Word/);
  await assert.rejects(extractExamFile(new File(['broken'], 'invalid.png')), /kích thước ảnh/);
  const header = new DataView(new ArrayBuffer(24));
  header.setUint32(0, 0x89504e47);
  header.setUint32(4, 0x0d0a1a0a);
  header.setUint32(12, 0x49484452);
  header.setUint32(16, 8_000);
  header.setUint32(20, 8_000);
  await assert.rejects(extractExamFile(new File([header.buffer], 'oversized.png')), /32 megapixel/);
});
