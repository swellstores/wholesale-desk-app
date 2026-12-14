// Writes (POST, PUT) for every Wholesale Desk function.
//
// The functions runtime's Swell client (the CLI's swell-function-wrapper.js, bundled into every function: SwellAPI
// makeRequest) sets Content-Length to the JSON's character count, not its byte count. Workers keep that header and
// cut the body to it (checked in workerd: a 33-byte body sent with Content-Length 32 reads as 32 bytes), so a write
// with any non-ASCII text (é, –, ’: company names, product names, notes) reaches Swell truncated and fails. The same
// bug is in @swell/apps-sdk 1.x.
// An ASCII body goes through req.swell as usual. Any other is sent here to the same endpoint with the same
// credentials, with its non-ASCII characters escaped (é): the same JSON value, in an ASCII body whose length
// can't be miscounted. Remove this once the wrapper sets the byte length.
import type { StoreApi } from './store-api';
import { isObj } from './util';

const NON_ASCII = /[^\u0000-\u007f]/;

export const asciiJson = (data: unknown): string =>
  JSON.stringify(data).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

async function send(swell: SwellAPI, method: 'POST' | 'PUT', url: string, data: unknown): Promise<any> {
  if (!NON_ASCII.test(JSON.stringify(data))) return method === 'POST' ? swell.post(url, data) : swell.put(url, data);
  const endpointUrl = url.replace(/^\//, '');
  const response = await fetch(`${swell.baseUrl}/${endpointUrl}`, {
    method,
    headers: {
      Authorization: `Basic ${swell.toBase64(swell.basicAuth)}`,
      'User-Agent': 'swell-functions/1.0',
      'Content-Type': 'application/json',
      ...(swell.request?.id ? { 'Swell-Request-ID': swell.request.id } : {}),
    },
    body: asciiJson(data),
  });
  const text = await response.text();
  let result: any;
  try {
    result = JSON.parse(text);
  } catch {
    result = text.trim();
  }
  // as req.swell answers: an error status, or a 2xx write answer with errors, is thrown
  if (response.status > 299) throw new SwellError(result, { status: response.status, method, endpointUrl });
  if (isObj(result) && result.errors) throw new SwellError(result.errors, { status: 400, method, endpointUrl });
  return result;
}

export const swellPost = (swell: SwellAPI, url: string, data: unknown) => send(swell, 'POST', url, data);
export const swellPut = (swell: SwellAPI, url: string, data: unknown) => send(swell, 'PUT', url, data);

// req.swell as the shared storefront logic's StoreApi, writing through send() above
export const functionsApi = (swell: SwellAPI): StoreApi => ({
  get: (path, query) => swell.get(path, query as SwellData),
  post: (path, data) => swellPost(swell, path, data),
  put: (path, data) => swellPut(swell, path, data),
  delete: (path) => swell.delete(path),
  settings: () => swell.settings(),
});
