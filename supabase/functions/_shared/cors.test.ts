import { assertEquals } from 'jsr:@std/assert@1';
import { corsHeadersFor } from './cors.ts';

function reqWithOrigin(origin: string | null) {
  const headers = new Headers();
  if (origin) headers.set('origin', origin);
  return new Request('https://example.com/fn', { headers });
}

Deno.test('corsHeadersFor ecoa a origem quando está na allowlist (produção)', () => {
  const headers = corsHeadersFor(reqWithOrigin('https://eafit.com.br'));
  assertEquals(headers['Access-Control-Allow-Origin'], 'https://eafit.com.br');
});

Deno.test('corsHeadersFor aceita a origem do app Android', () => {
  assertEquals(corsHeadersFor(reqWithOrigin('https://localhost'))['Access-Control-Allow-Origin'], 'https://localhost');
});

Deno.test('corsHeadersFor recusa localhost de dev e o endereço antigo sem CORS_ALLOWED_ORIGINS', () => {
  for (const origin of ['http://localhost:5173', 'http://localhost:5174', 'https://elinaldoa.github.io']) {
    assertEquals(corsHeadersFor(reqWithOrigin(origin))['Access-Control-Allow-Origin'], 'https://eafit.com.br');
  }
});

Deno.test('corsHeadersFor aceita as origens extras do CORS_ALLOWED_ORIGINS', () => {
  const realGet = Deno.env.get;
  Deno.env.get = (name: string) => name === 'CORS_ALLOWED_ORIGINS' ? ' http://localhost:5173, https://elinaldoa.github.io ' : undefined;
  try {
    for (const origin of ['http://localhost:5173', 'https://elinaldoa.github.io']) {
      assertEquals(corsHeadersFor(reqWithOrigin(origin))['Access-Control-Allow-Origin'], origin);
    }
  } finally {
    Deno.env.get = realGet;
  }
});

Deno.test('corsHeadersFor cai pro domínio de produção quando a origem não está na allowlist', () => {
  const headers = corsHeadersFor(reqWithOrigin('https://site-nao-autorizado.com'));
  assertEquals(headers['Access-Control-Allow-Origin'], 'https://eafit.com.br');
});

Deno.test('corsHeadersFor cai pro domínio de produção quando não há header Origin', () => {
  const headers = corsHeadersFor(reqWithOrigin(null));
  assertEquals(headers['Access-Control-Allow-Origin'], 'https://eafit.com.br');
});
