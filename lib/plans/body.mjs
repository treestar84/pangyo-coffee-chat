import { fail } from '../status/core.mjs';
const MAX_BODY_BYTES = 2048;
export async function readBody(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?\s*$/i.test(contentType)) fail(415, 'json_required', 'JSON 요청이 필요합니다.');
  const size = request.headers.get('content-length');
  if (size && (!/^\d+$/.test(size) || Number(size) > MAX_BODY_BYTES)) fail(413, 'body_too_large', '요청이 너무 큽니다.');
  const reader = request.body?.getReader();
  if (!reader) fail(400, 'invalid_json', 'JSON 객체를 보내 주세요.');
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        fail(413, 'body_too_large', '요청이 너무 큽니다.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail(400, 'invalid_json', '올바른 JSON 객체를 보내 주세요.'); }
}

