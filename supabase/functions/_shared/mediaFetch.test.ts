import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { downloadMedia, isAllowedMediaUrl } from './mediaFetch.ts';

const SUPA = 'https://proj.supabase.co';
const BUCKET = `${SUPA}/storage/v1/object/public/marketing-media/`;

Deno.test('só o bucket marketing-media e as artes do site', () => {
  assertEquals(isAllowedMediaUrl(`${BUCKET}a.mp4`, SUPA), true);
  assertEquals(isAllowedMediaUrl('https://eafit.com.br/img/marketing/a.mp4', SUPA), true);
  for (const url of [
    'http://169.254.169.254/latest', 'https://eafit.com.br/img/a.mp4', 'https://eafit.com.br.x.com/img/marketing/a.mp4',
    'https://eafit.com.br/img/marketing/../../a', 'https://eafit.com.br/img/marketing/%2e%2e/a', `${BUCKET}%2F..%2Fx`,
    `${SUPA}/storage/v1/object/public/progress-photos/a`, 'https://u:p@eafit.com.br/img/marketing/a.mp4', 'file:///etc/passwd', 'x',
  ]) assertEquals(isAllowedMediaUrl(url, SUPA), false, url);
});

Deno.test('redirecionamento para fora é recusado sem ser seguido', async () => {
  const seen: string[] = [];
  const fn = ((url: string) => {
    seen.push(String(url));
    return Promise.resolve(new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/x' } }));
  }) as typeof fetch;
  await assertRejects(() => downloadMedia(fn, `${BUCKET}a.mp4`, SUPA), Error, 'biblioteca');
  assertEquals(seen, [`${BUCKET}a.mp4`]);
});

Deno.test('passa do limite de tamanho: recusa', async () => {
  const fn = (() => Promise.resolve(new Response(new Uint8Array(20)))) as typeof fetch;
  await assertRejects(() => downloadMedia(fn, `${BUCKET}a.mp4`, SUPA, 10), Error, '100 MB');
  assertEquals((await downloadMedia(fn, `${BUCKET}a.mp4`, SUPA, 20)).length, 20);
});
