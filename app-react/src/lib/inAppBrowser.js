import { isNative } from './native';
import { pendingRef } from './ambassadorRef';
import { pendingPersonalInvite } from './trainerInvite';
import { pendingAttribution } from './attribution';
import { pendingPartnerCampaign } from './partnerCampaign';

// Navegador de dentro de outro app (Instagram, TikTok, Facebook…): o Google
// recusa o login nele (disallowed_useragent). A tela de acesso avisa e manda
// abrir no navegador do aparelho em vez de sair para uma página de erro.
const IN_APP_RE = /Instagram|Barcelona|FBAN|FBAV|FB_IAB|FBIOS|musical_ly|BytedanceWebview|TikTok|trill_|\bLine\/|Snapchat|LinkedInApp|Twitter|Pinterest\/|; wv\)/i;

export function isInAppBrowser(userAgent = globalThis.navigator?.userAgent) {
  // O app Android também é uma WebView, mas já abre o Google no navegador do sistema.
  if (isNative()) return false;
  return IN_APP_RE.test(String(userAgent || ''));
}

export function isAndroid(userAgent = globalThis.navigator?.userAgent) {
  return /android/i.test(String(userAgent || ''));
}

// Endereço para abrir fora. O armazenamento do navegador interno não passa para
// o Chrome/Safari, então indicação, convite e origem vão de volta no link.
export function externalAppUrl(win = window) {
  const url = new URL(win.location.origin + win.location.pathname);
  const set = (key, value) => { if (value) url.searchParams.set(key, value); };
  const ref = pendingRef();
  const utm = pendingAttribution();
  set('ref', ref?.code);
  set('personal', pendingPersonalInvite());
  set('utm_source', utm?.source || (ref && ref.source !== 'direto' ? ref.source : ''));
  set('utm_campaign', pendingPartnerCampaign() || utm?.campaign);
  set('utm_medium', utm?.medium);
  set('utm_content', utm?.content);
  return url.toString();
}

// Android: abre o endereço direto no Chrome.
export function chromeIntentUrl(address) {
  const url = new URL(address);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;end`;
}
