import { drawQr } from './qr';
import { trainerInviteLink } from './trainerInvite';
import { t } from './i18n';

// Cartaz de captação do personal: QR do link de convite, o código e o nome, em
// PNG para imprimir ou mandar. Desenhado no próprio aparelho (canvas), sem serviço
// externo. A parte de desenho recebe o contexto, então dá para testar sem navegador.
export const POSTER_W = 1080;
export const POSTER_H = 1350;
const ACCENT = '#f97316';
const INK = '#18181b';
const MUTED = '#71717a';

// Corta o texto com reticências até caber em `max` pixels.
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

export function drawInvitePoster(ctx, { code, name = '', link = trainerInviteLink(code), w = POSTER_W, h = POSTER_H } = {}) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(0, 0, w, 150);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px system-ui, sans-serif';
  ctx.fillText('EAFIT', w / 2, 100);

  ctx.fillStyle = INK;
  ctx.font = '800 78px system-ui, sans-serif';
  ctx.fillText(t('Treine comigo'), w / 2, 290);
  if (name) {
    ctx.fillStyle = MUTED;
    ctx.font = '600 46px system-ui, sans-serif';
    ctx.fillText(fit(ctx, t('com {name}', { name }), w - 140), w / 2, 360);
  }

  // QR em um quadro branco com margem (leitores precisam da zona silenciosa).
  const qr = 620;
  const x = (w - qr) / 2;
  const y = 430;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 40, y - 40, qr + 80, qr + 80);
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 4;
  ctx.strokeRect(x - 40, y - 40, qr + 80, qr + 80);
  drawQr(ctx, link, x, y, qr, INK);

  ctx.fillStyle = INK;
  ctx.font = '600 44px system-ui, sans-serif';
  ctx.fillText(t('Aponte a câmera do celular'), w / 2, y + qr + 130);

  ctx.fillStyle = MUTED;
  ctx.font = '500 38px system-ui, sans-serif';
  ctx.fillText(t('ou use o código no app:'), w / 2, y + qr + 200);
  ctx.fillStyle = ACCENT;
  ctx.font = '800 96px ui-monospace, monospace';
  ctx.fillText(code, w / 2, y + qr + 305);

  ctx.fillStyle = MUTED;
  ctx.font = '500 32px system-ui, sans-serif';
  ctx.fillText(fit(ctx, link, w - 120), w / 2, h - 60);
}

export async function renderInvitePoster({ code, name }) {
  const canvas = document.createElement('canvas');
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  drawInvitePoster(canvas.getContext('2d'), { code, name });
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('poster_failed'))), 'image/png');
  });
}

export const posterFileName = code => `eafit-convite-${String(code).toLowerCase()}.png`;

// 'shared' | 'downloaded' | 'cancelled'
export async function shareOrDownloadPng(blob, fileName, title) {
  const file = new File([blob], fileName, { type: 'image/png' });
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
