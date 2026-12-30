import { assertEquals } from 'jsr:@std/assert@1';
import { isAllowedPushEndpoint } from './pushHosts.ts';

Deno.test('aceita os serviços de push dos navegadores e o token do app', () => {
  for (const url of [
    'fcm:abc', 'https://fcm.googleapis.com/fcm/send/a', 'https://android.googleapis.com/gcm/send/a', 'https://jmt17.google.com/fcm/send/a',
    'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a',
    'https://wns2-bl2p.notify.windows.com/w/?token=a', 'https://fcm.googleapis.com:443/a',
  ]) assertEquals(isAllowedPushEndpoint(url), true, url);
});

Deno.test('recusa o resto', () => {
  for (const url of [
    '', 'fcm:', 'http://fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://localhost/a', 'https://10.0.0.1/a',
    'https://fcm.googleapis.com.atacante.com/a', 'https://atacante.com/.push.apple.com', 'https://push.apple.com.x.io/a',
    'https://evilnotify.windows.com.br/a', 'https://u:p@fcm.googleapis.com/a',
  ]) assertEquals(isAllowedPushEndpoint(url), false, url);
});
