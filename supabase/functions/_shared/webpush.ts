// Envio de push (web push e app Android), usado por todas as funções.
import webpush from 'npm:web-push@3.6.7';
import { isFcmEndpoint, sendFcm } from './fcm.ts';
import { isAllowedPushEndpoint } from './pushHosts.ts';
import { mapPool } from './pool.ts';

// Socket parado (timeout do web-push) e teto do envio inteiro: um servidor que
// responde a conta-gotas não pode segurar a função.
export const PUSH_SOCKET_TIMEOUT_MS = 8_000;
export const PUSH_DEADLINE_MS = 10_000;
const PUSH_CONCURRENCY = 10;

export function configureVapid() {
  const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!;
  const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!;
  webpush.setVapidDetails('mailto:contato.eafit@gmail.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

export type PushSubscriptionRow = { endpoint: string; p256dh: string; auth: string };
export type PushPayload = { title: string; body: string; tag?: string; url?: string; campaign?: string };
export type PushResult = 'sent' | 'stale' | 'error';

export async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('tempo esgotado')), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

// Envia pra uma subscription; retorna 'sent', 'stale' (404/410 — o chamador
// deve apagar a linha) ou 'error' (outra falha, só loga).
export async function sendWebPush(sub: PushSubscriptionRow, payload: PushPayload): Promise<PushResult> {
  // Token do app Android (endpoint 'fcm:<token>'): vai por FCM, não por web push.
  if (isFcmEndpoint(sub.endpoint)) return sendFcm(sub.endpoint, payload);
  // O endpoint identifica o aparelho: nunca vai para o log.
  if (!isAllowedPushEndpoint(sub.endpoint)) {
    console.error('sendWebPush: serviço de push não permitido');
    return 'error';
  }
  try {
    // Sem `url` no payload, o service worker abre o endereço do próprio app
    // (APP_URL em app-react/src/sw.js) — vale pro app instalado no endereço
    // antigo (/EAFIT/) e no novo (/app/).
    await withDeadline(
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { timeout: PUSH_SOCKET_TIMEOUT_MS },
      ),
      PUSH_DEADLINE_MS,
    );
    return 'sent';
  } catch (err) {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) return 'stale';
    console.error('sendWebPush error:', statusCode ?? (err as { name?: string })?.name ?? '-');
    return 'error';
  }
}

// Várias inscrições em paralelo. `payloadFor` devolve null para pular uma;
// `stale` são os endpoints a apagar (push_drop_stale).
export async function sendWebPushAll<S extends PushSubscriptionRow>(
  subs: S[],
  payloadFor: (sub: S) => PushPayload | null,
): Promise<{ sent: number; stale: string[] }> {
  const stale: string[] = [];
  let sent = 0;
  await mapPool(subs, PUSH_CONCURRENCY, async (sub) => {
    const payload = payloadFor(sub);
    if (!payload) return;
    const result = await sendWebPush(sub, payload);
    if (result === 'sent') sent++;
    else if (result === 'stale') stale.push(sub.endpoint);
  });
  return { sent, stale };
}
