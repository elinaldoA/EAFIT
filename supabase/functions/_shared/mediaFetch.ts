// Download da mídia que o próprio servidor busca (TikTok e YouTube recebem os
// bytes). A URL vem do post, gravada pelo painel: só o bucket marketing-media e
// as artes do site valem, inclusive em cada redirecionamento, e com teto de tamanho.
import { PublicError } from './errors.ts';

export const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // o mesmo limite do bucket
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 90_000;
// Artes de marketing e vídeos de exercício que o painel oferece em Publicar.
const SITE_MEDIA = ['https://eafit.com.br/img/marketing/', 'https://eafit.com.br/app/videos/'];

function supabaseUrlFromEnv(): string {
  try {
    return Deno.env.get('SUPABASE_URL') || '';
  } catch {
    return ''; // sem permissão de ler variáveis (testes)
  }
}

export function isAllowedMediaUrl(url: string, supabaseUrl = supabaseUrlFromEnv()): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  // Barra codificada poderia virar "../" do lado do servidor.
  if (parsed.username || parsed.password || /%2f|%5c/i.test(parsed.pathname)) return false;
  const bases = [...SITE_MEDIA];
  if (supabaseUrl) bases.push(`${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/marketing-media/`);
  return bases.some((base) => parsed.href.startsWith(base));
}

const tooBig = () => new PublicError('O vídeo passa de 100 MB.');

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(res.headers.get('content-length') || 0) > maxBytes) throw tooBig();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function downloadMedia(
  fetchFn: typeof fetch, url: string, supabaseUrl = supabaseUrlFromEnv(), maxBytes = MAX_MEDIA_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedMediaUrl(current, supabaseUrl)) throw new PublicError('A mídia precisa ser da biblioteca do painel ou do site da EAFIT.');
    const res = await fetchFn(current, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (location) {
      await res.body?.cancel();
      current = new URL(location, current).href;
      continue;
    }
    if (!res.ok) throw new PublicError(`Não deu para baixar o vídeo da biblioteca (HTTP ${res.status}).`);
    return await readLimited(res, maxBytes);
  }
  throw new PublicError('A mídia redireciona vezes demais.');
}
