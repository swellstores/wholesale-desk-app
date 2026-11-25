import { describe, it, expect, afterEach, vi } from 'vitest';
import { asciiJson, swellPost, swellPut } from '../../functions/lib/write';
import { fakeSwell } from '../helpers/fake-swell';

afterEach(() => vi.restoreAllMocks());

describe('writes (lib/write.ts)', () => {
  it('escapes non-ASCII to \\u: the same JSON value, an ASCII body', () => {
    const data = { company: 'Harbor Street Café', note: 'Two sites – “soon” 😀' };
    const body = asciiJson(data);
    expect(/^[\x00-\x7f]*$/.test(body)).toBe(true);
    expect(JSON.parse(body)).toEqual(data);
    expect(body.length).toBe(new TextEncoder().encode(body).length);
  });

  it('an ASCII body goes through req.swell; another is sent with fetch to the same endpoint, without Content-Length', async () => {
    const fake = fakeSwell({ db: { accounts: [{ id: 'a1', name: 'x' }] } });
    await swellPut(fake.swell, '/accounts/a1', { name: 'Harbor' });
    expect(fake.calls.at(-1)).toMatchObject({ method: 'PUT', url: '/accounts/a1' });
    expect(fake.calls.at(-1)!.via).toBeUndefined();

    const created = await swellPost(fake.swell, '/accounts', { name: 'Café' });
    expect(created).toMatchObject({ name: 'Café' });
    const sent = fake.calls.at(-1)!;
    expect(sent).toMatchObject({ method: 'POST', url: '/accounts', via: 'fetch' });
    expect(sent.headers).toMatchObject({ Authorization: `Basic ${btoa('store:token')}`, 'Content-Type': 'application/json', 'Swell-Request-ID': 'req-test' });
    expect(Object.keys(sent.headers!).map((h) => h.toLowerCase())).not.toContain('content-length');
  });

  it('an error answer is thrown as req.swell throws it', async () => {
    const fake = fakeSwell();
    await expect(swellPut(fake.swell, '/accounts/missing', { name: 'Café' })).rejects.toMatchObject({ status: 404 });
  });
});
