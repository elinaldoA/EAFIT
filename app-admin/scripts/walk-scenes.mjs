// Ilustrações animadas (canvas) das cenas das peças de suspense do EAFIT Walk. Cada cena desenha o fundo inteiro
// (1080x1920) e deixa livre a faixa de baixo (y > 1280) para a legenda. `t` = segundos desde o início da peça.
const W = 1080;
const H = 1920;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;
const lerp = (a, b, k) => a + (b - a) * k;

const C = { cream: '#f5ead6', skin: '#f2c29b', orange: '#f97316', green: '#22c55e', slate: '#334155', dark: '#0b1410' };

function vgrad(ctx, y0, y1, stops, x = 0, w = W) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(x, y0, w, y1 - y0);
}
function circle(ctx, x, y, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function rr(ctx, x, y, w, h, r, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
function line(ctx, x1, y1, x2, y2, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function poly(ctx, pts, fill) { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); }

// Pessoa de perfil (ou de costas). (x, y) = pés; h = altura; ph = fase do passo; dir = 1 olha para a direita.
function person(ctx, x, y, h, ph, o = {}) {
  const { shirt = C.orange, pants = C.slate, skin = C.skin, hair = '#3b2314', back = false, dir = 1, stoop = 0, cane = false, shoe = C.cream, still = false } = o;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  const lw = h * 0.1;
  const hip = [0, -0.5 * h];
  const nx = stoop * h * 0.12;
  const sh = [nx, -0.78 * h];
  const leg = (s) => {
    const a = still ? 0 : Math.sin(ph + (s > 0 ? 0 : Math.PI));
    const lift = still ? 0 : Math.max(0, Math.cos(ph + (s > 0 ? 0 : Math.PI)));
    const fx = a * 0.2 * h; const fy = -lift * 0.05 * h;
    const side = back ? s * 0.07 * h : 0;
    line(ctx, hip[0] + side, hip[1], fx + side, fy - 0.02 * h, lw * 0.95, pants);
    ctx.fillStyle = shoe; ctx.beginPath(); ctx.ellipse(fx + side + 0.03 * h, fy - 0.012 * h, 0.075 * h, 0.032 * h, 0, 0, Math.PI * 2); ctx.fill();
  };
  const arm = (s) => {
    const a = still ? 0 : -Math.sin(ph + (s > 0 ? 0 : Math.PI));
    const side = back ? s * 0.12 * h : 0;
    const hx = sh[0] + a * 0.15 * h + side; const hy = -0.5 * h;
    line(ctx, sh[0] + side * 0.8, sh[1], hx, hy, lw * 0.7, shirt);
    circle(ctx, hx, hy + 0.01 * h, lw * 0.4, skin);
    return [hx, hy];
  };
  leg(-1);
  arm(-1);
  line(ctx, hip[0], hip[1], sh[0], sh[1], lw * 1.45, shirt);
  leg(1);
  circle(ctx, nx, -0.9 * h, 0.1 * h, skin);
  if (back) circle(ctx, nx, -0.91 * h, 0.103 * h, hair);
  else {
    ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(nx - 0.01 * h, -0.915 * h, 0.105 * h, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    circle(ctx, nx + 0.1 * h, -0.89 * h, 0.018 * h, skin);
  }
  const hand = arm(1);
  if (cane) line(ctx, hand[0], hand[1], hand[0] + 0.03 * h, 0, lw * 0.28, '#7c4a1d');
  ctx.restore();
}

// Cachorro olhando para a direita; (x, y) = chão sob o corpo.
function dog(ctx, x, y, s, ph, wag) {
  ctx.save();
  ctx.translate(x, y + Math.sin(ph * 2) * 5 * s);
  ctx.scale(s, s);
  const fur = '#c68642'; const dark = '#7c4a1d';
  for (const [xo, k] of [[-95, 0], [100, 0.5], [-120, Math.PI], [75, Math.PI + 0.5]]) {
    const a = Math.sin(ph + k); const l = Math.max(0, Math.cos(ph + k));
    line(ctx, xo, -70, xo + a * 55, -l * 25, 24, dark);
  }
  const ta = 0.9 + Math.sin(wag) * 0.5;
  line(ctx, -140, -135, -140 - Math.cos(ta) * 80, -135 - Math.sin(ta) * 95, 22, fur);
  rr(ctx, -150, -165, 310, 120, 60, fur);
  rr(ctx, -20, -125, 170, 70, 35, '#e9b97a');
  circle(ctx, 190, -180, 58, fur);
  rr(ctx, 205, -190, 78, 50, 25, '#e9b97a');
  circle(ctx, 278, -176, 13, '#2b1810');
  ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(160, -215, 22, 44, 0.5 + Math.sin(ph * 2) * 0.1, 0, Math.PI * 2); ctx.fill();
  circle(ctx, 208, -198, 7, '#2b1810');
  ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.ellipse(250, -140, 12, 18 + Math.sin(ph * 2) * 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 14; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(140, -150, 52, 2.2, 3.6); ctx.stroke();
  ctx.restore();
}

function door(ctx, x, y, w, h, open, light) {
  rr(ctx, x - 22, y - 22, w + 44, h + 22, 10, '#2a1f17');
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, light[0]); g.addColorStop(1, light[1]);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const pw = w * (1 - open * 0.82);
  rr(ctx, x, y, pw, h, 6, '#6b4423');
  rr(ctx, x + 24, y + 30, Math.max(0, pw - 48), h * 0.36, 8, '#5a381c');
  rr(ctx, x + 24, y + h * 0.5, Math.max(0, pw - 48), h * 0.4, 8, '#5a381c');
  circle(ctx, x + pw - 28, y + h * 0.55, 10, '#fbbf24');
}

export const SCENES = {
  // 1: tênis sendo amarrado na porta de casa
  s01(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#2a2018'], [1, '#120e0a']]);
    door(ctx, 330, 300, 420, 680, 0.55, ['#fde68a', '#f59e0b']);
    rr(ctx, 0, 980, W, 940, 0, '#1b140f');
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(540, 985, 300, 26, 0, 0, Math.PI * 2); ctx.fill();
    rr(ctx, 290, 925, 500, 56, 28, C.cream);
    ctx.fillStyle = C.orange; ctx.beginPath();
    ctx.moveTo(310, 930); ctx.lineTo(310, 800); ctx.quadraticCurveTo(318, 735, 410, 730); ctx.lineTo(470, 790);
    ctx.quadraticCurveTo(560, 825, 650, 860); ctx.quadraticCurveTo(790, 880, 795, 930); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C.cream; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(360, 905); ctx.quadraticCurveTo(480, 830, 640, 885); ctx.stroke();
    for (let i = 0; i < 3; i += 1) { const px = 490 + i * 52; line(ctx, px, 800 + i * 20, px + 44, 830 + i * 20, 9, '#fff'); line(ctx, px + 44, 800 + i * 20, px, 830 + i * 20, 9, '#fff'); }
    const b = ease((t - 2.2) / 0.9);
    ctx.save(); ctx.translate(640, 865); ctx.scale(b, b);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-38, -18, 46, 22, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(38, -18, 46, 22, 0.5, 0, Math.PI * 2); ctx.fill();
    circle(ctx, 0, 0, 14, '#e5e7eb');
    ctx.restore();
    if (b < 1) { const w = Math.sin(t * 5) * 12; line(ctx, 640, 865, 620 + w, 960, 9, '#fff'); line(ctx, 640, 865, 680 - w, 960, 9, '#fff'); }
  },
  // 2: calçada vazia ao amanhecer
  s02(ctx, t) {
    vgrad(ctx, 0, 1050, [[0, '#1b2a4a'], [0.55, '#6b4a7a'], [1, '#f59e0b']]);
    const sy = 1060 - ease(t / 13) * 330;
    const glow = ctx.createRadialGradient(540, sy, 0, 540, sy, 460);
    glow.addColorStop(0, 'rgba(253,230,138,.65)'); glow.addColorStop(1, 'rgba(253,230,138,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 300, W, 900);
    circle(ctx, 540, sy, 120, '#fde68a');
    rr(ctx, 0, 1050, W, 870, 0, '#1d2a22');
    for (const [x, s] of [[110, 1], [250, 0.7], [900, 1], [790, 0.7]]) { rr(ctx, x - 10 * s, 1050 - 130 * s, 20 * s, 130 * s, 6, '#0d1511'); circle(ctx, x, 1050 - 170 * s, 80 * s, '#10201a'); }
    poly(ctx, [[505, 1050], [575, 1050], [1020, 1500], [60, 1500]], '#3b4351');
    line(ctx, 540, 1055, 540, 1500, 6, 'rgba(255,255,255,.25)');
    rr(ctx, 840, 720, 14, 330, 6, '#0d1511'); circle(ctx, 847, 715, 22, `rgba(253,230,138,${0.5 + 0.5 * ease(t / 5)})`);
  },
  // 3: sofá, depois a porta aberta
  s03(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#1c2a24'], [1, '#0c1511']]);
    rr(ctx, 0, 1040, W, 880, 0, '#10201a');
    const o = ease((t - 4.8) / 2.2);
    door(ctx, 720, 480, 250, 560, o, ['#fde68a', '#86efac']);
    rr(ctx, 70, 760, 360, 230, 40, '#475569');
    rr(ctx, 40, 900, 420, 140, 36, '#64748b');
    rr(ctx, 30, 830, 70, 210, 30, '#475569'); rr(ctx, 400, 830, 70, 210, 30, '#475569');
    const p = ease((t - 1.2) / 8.8);
    const x = lerp(250, 830, p);
    for (let i = 0; i < 9; i += 1) { const dx = lerp(300, 820, i / 8); if (dx < x - 30) circle(ctx, dx, 1090, 9, 'rgba(134,239,172,.8)'); }
    person(ctx, x, 1040, 360, (t - 1.2) * 7, { still: t < 1.2 || p >= 1 });
  },
  // 4: duas pessoas andando de costas
  s04(ctx, t) {
    vgrad(ctx, 0, 1000, [[0, '#2b1d5a'], [0.6, '#c2410c'], [1, '#fbbf24']]);
    circle(ctx, 540, 990, 170, '#fde68a');
    rr(ctx, 0, 990, W, 930, 0, '#16201a');
    poly(ctx, [[500, 990], [580, 990], [1060, 1500], [20, 1500]], '#3b4351');
    const p = clamp(t / 16);
    const y = lerp(1480, 1180, p); const h = lerp(560, 340, p); const sp = lerp(210, 120, p);
    person(ctx, 540 - sp / 2, y, h, t * 5, { back: true, shirt: '#22c55e', pants: '#1e293b', hair: '#2b1810' });
    person(ctx, 540 + sp / 2, y + 6, h * 0.94, t * 5 + 0.8, { back: true, shirt: '#38bdf8', pants: '#3b3b55', hair: '#d6b25e' });
  },
  // 5: cachorro puxando a guia
  s05(ctx, t) {
    vgrad(ctx, 0, 1000, [[0, '#7dd3fc'], [1, '#e0f2fe']]);
    vgrad(ctx, 1000, H, [[0, '#16a34a'], [1, '#14532d']]);
    for (let i = 0; i < 4; i += 1) { const x = ((i * 380 - t * 110) % 1520 + 1520) % 1520 - 220; rr(ctx, x - 16, 700, 32, 300, 8, '#7c4a1d'); circle(ctx, x, 660, 130, '#15803d'); circle(ctx, x + 70, 720, 90, '#16a34a'); }
    for (let i = 0; i < 12; i += 1) { const x = ((i * 130 - t * 330) % 1500 + 1500) % 1500 - 200; line(ctx, x, 1090 + (i % 3) * 45, x + 14, 1060 + (i % 3) * 45, 6, '#14532d'); }
    const ph = t * 12;
    const dx = 640 + Math.sin(t * 2) * 12;
    dog(ctx, dx, 1130, 1.25, ph, t * 14);
    const hx = 40; const hy = 800;
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(hx + 30, hy); ctx.quadraticCurveTo(300, hy + 140, dx + 260, 960); ctx.stroke();
    line(ctx, -60, 860, hx, hy, 60, C.orange); circle(ctx, hx + 20, hy, 36, C.skin);
  },
  // 6: pés em folhas secas
  s06(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#3b2514'], [0.55, '#5b3a1e'], [1, '#2b1a0d']]);
    rr(ctx, 0, 1010, W, 910, 0, '#4a2f17');
    const ph = t * 5;
    for (const s of [-1, 1]) {
      const a = Math.sin(ph + (s > 0 ? 0 : Math.PI)); const l = Math.max(0, Math.cos(ph + (s > 0 ? 0 : Math.PI)));
      const fx = 540 + a * 170; const fy = 990 - l * 90;
      line(ctx, 540 + s * 14, 380, fx, fy - 20, 96, s > 0 ? '#334155' : '#27303f');
      ctx.fillStyle = C.cream; ctx.beginPath(); ctx.ellipse(fx + 40, fy, 120, 44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = s > 0 ? C.orange : '#c2570f'; ctx.beginPath(); ctx.ellipse(fx + 30, fy - 24, 100, 40, 0, 0, Math.PI * 2); ctx.fill();
    }
    const cols = ['#ea580c', '#b91c1c', '#f59e0b', '#a16207', '#dc2626'];
    for (let i = 0; i < 46; i += 1) {
      const sd = i * 97.13;
      const onGround = i % 3 !== 0;
      const x = ((sd * 7 - t * (onGround ? 260 : 60)) % 1300 + 1300) % 1300 - 110;
      const y = onGround ? 1000 + ((sd * 3) % 150) : ((sd * 5 + t * 150) % 1000) + 100;
      ctx.save(); ctx.translate(x, y); ctx.rotate(sd + t * (onGround ? 0.2 : 1.6));
      ctx.fillStyle = cols[i % cols.length]; ctx.beginPath(); ctx.ellipse(0, 0, 30, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  },
  // 7: pessoa idosa numa praça
  s07(ctx, t) {
    vgrad(ctx, 0, 1050, [[0, '#fde68a'], [1, '#fef3c7']]);
    rr(ctx, 0, 1050, W, 870, 0, '#86a873');
    poly(ctx, [[440, 1050], [640, 1050], [1100, 1500], [-20, 1500]], '#d6c7a1');
    for (const [x, s] of [[130, 1.2], [960, 1.1]]) { rr(ctx, x - 24 * s, 650, 48 * s, 400, 10, '#7c4a1d'); circle(ctx, x, 580, 190 * s, '#15803d'); circle(ctx, x - 90 * s, 660, 120 * s, '#16a34a'); circle(ctx, x + 90 * s, 650, 130 * s, '#166534'); }
    rr(ctx, 560, 930, 300, 28, 8, '#7c4a1d'); rr(ctx, 560, 860, 300, 22, 8, '#7c4a1d'); line(ctx, 590, 958, 590, 1030, 12, '#3f2a14'); line(ctx, 830, 958, 830, 1030, 12, '#3f2a14');
    const x = lerp(150, 760, ease(t / 16));
    person(ctx, x, 1330, 520, t * 2.6, { shirt: '#a78bfa', pants: '#475569', hair: '#f3f4f6', stoop: 0.5, cane: true, shoe: '#5b3a1e' });
  },
  // 8: fone no ouvido
  s08(ctx, t, beat) {
    vgrad(ctx, 0, H, [[0, '#0b2a2a'], [1, '#06141a']]);
    const pu = Math.exp(-(t % beat) * 6);
    for (let i = 0; i < 4; i += 1) { const r = 330 + i * 70 + ((t * 90) % 70) + pu * 14; ctx.strokeStyle = `rgba(34,197,94,${0.28 - i * 0.06})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(540, 720, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.save(); ctx.translate(540, 720); ctx.scale(1 + 0.03 * pu, 1 + 0.03 * pu);
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 46; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, 250, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    rr(ctx, -330, -40, 150, 300, 66, C.orange); rr(ctx, 180, -40, 150, 300, 66, C.orange);
    rr(ctx, -300, -10, 70, 240, 34, '#c2570f'); rr(ctx, 230, -10, 70, 240, 34, '#c2570f');
    ctx.restore();
    ctx.fillStyle = C.green; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 7; i += 1) {
      const k = ((t * 0.35 + i / 7) % 1); const x = 540 + Math.sin(i * 2.3 + t) * 380; const y = 1000 - k * 800;
      ctx.globalAlpha = Math.sin(k * Math.PI); ctx.font = `800 ${70 + (i % 3) * 20}px Arial`; ctx.fillText(i % 2 ? '♪' : '♫', x, y);
    }
    ctx.globalAlpha = 1;
  },
  // 9: janela com chuva, depois sol
  s09(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#1f2937'], [1, '#111827']]);
    const m = ease((t - 6.2) / 3);
    ctx.save(); ctx.beginPath(); ctx.rect(250, 330, 580, 740); ctx.clip();
    vgrad(ctx, 330, 1070, [[0, `rgb(${Math.round(lerp(71, 56, m))},${Math.round(lerp(85, 189, m))},${Math.round(lerp(105, 248, m))})`], [1, `rgb(${Math.round(lerp(100, 224, m))},${Math.round(lerp(116, 242, m))},${Math.round(lerp(139, 254, m))})`]], 250, 580);
    if (m > 0) { const sg = ctx.createRadialGradient(660, 520, 0, 660, 520, 340); sg.addColorStop(0, `rgba(253,230,138,${0.9 * m})`); sg.addColorStop(1, 'rgba(253,230,138,0)'); ctx.fillStyle = sg; ctx.fillRect(250, 330, 580, 740); circle(ctx, 660, 520, 80 * m, '#fde68a'); }
    for (let i = 0; i < 4; i += 1) { const cx = ((i * 230 + t * 40 + m * 500 * (i % 2 ? 1 : -1)) % 900) - 120; circle(ctx, cx, 480 + (i % 2) * 90, 100, `rgba(100,116,139,${1 - m * 0.9})`); circle(ctx, cx + 90, 510 + (i % 2) * 90, 80, `rgba(100,116,139,${1 - m * 0.9})`); }
    const rain = 1 - ease((t - 6) / 2.5);
    for (let i = 0; i < 60; i += 1) { const x = 250 + ((i * 97) % 580); const y = 330 + (((i * 53) + t * 900) % 760); ctx.strokeStyle = `rgba(186,230,253,${0.7 * rain})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 10, y + 44); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 22; ctx.strokeRect(250, 330, 580, 740); line(ctx, 540, 330, 540, 1070, 16, '#e5e7eb'); line(ctx, 250, 700, 830, 700, 16, '#e5e7eb');
    rr(ctx, 220, 1070, 640, 36, 10, '#cbd5e1');
  },
  // 10: rua de bairro no fim de tarde
  s10(ctx, t) {
    vgrad(ctx, 0, 1050, [[0, '#7c2d12'], [0.55, '#ea580c'], [1, '#fde68a']]);
    circle(ctx, 540, 1040, 130, '#fef3c7');
    const hs = [[0, 700, 200, 350], [200, 780, 170, 270], [380, 740, 150, 310], [700, 720, 190, 330], [900, 790, 190, 260]];
    for (const [x, y, w, _h] of hs) {
      rr(ctx, x, y, w, 1050 - y, 0, '#2b1b17'); poly(ctx, [[x - 10, y], [x + w / 2, y - 90], [x + w + 10, y]], '#1f1311');
      for (let k = 0; k < 2; k += 1) rr(ctx, x + 30 + k * (w / 2 - 15), y + 60, 40, 56, 5, '#fbbf24');
    }
    rr(ctx, 0, 1050, W, 870, 0, '#1b1411');
    poly(ctx, [[480, 1050], [600, 1050], [1100, 1500], [-20, 1500]], '#3b3340');
    line(ctx, 540, 1060, 540, 1500, 6, 'rgba(255,255,255,.25)');
    for (const x of [150, 930]) { rr(ctx, x - 7, 800, 14, 340, 5, '#0d0a09'); circle(ctx, x, 790, 24, '#fde68a'); }
    const p = clamp(t / 12);
    person(ctx, 540, lerp(1450, 1130, p), lerp(480, 250, p), t * 4.5, { back: true, shirt: '#22c55e', pants: '#1e293b' });
  },
  // 11: calendário de parede
  s11(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#14231c'], [1, '#0a1410']]);
    rr(ctx, 120, 300, 840, 900, 36, C.cream);
    rr(ctx, 120, 300, 840, 140, 36, C.green); rr(ctx, 120, 380, 840, 60, 0, C.green);
    for (const x of [300, 780]) { rr(ctx, x - 14, 270, 28, 80, 14, '#0f172a'); }
    const dw = 840 / 7;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let n = 1;
    for (let r = 0; r < 5; r += 1) for (let c = 0; c < 7; c += 1) {
      if (n > 31) break;
      const cx = 120 + dw * (c + 0.5); const cy = 520 + r * 126;
      ctx.fillStyle = '#334155'; ctx.font = '700 46px Arial'; ctx.fillText(String(n), cx, cy);
      const k = ease((t - 1 - (n - 1) * 0.5) / 0.4);
      if (k > 0 && n <= 14) { circle(ctx, cx, cy, 44 * k, 'rgba(34,197,94,.9)'); ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - 18, cy + 2); ctx.lineTo(cx - 4, cy + 16); ctx.lineTo(cx + 20, cy - 14); ctx.stroke(); ctx.restore(); }
      n += 1;
    }
  },
  // 12: sombra de alguém andando
  s12(ctx, t) {
    vgrad(ctx, 0, 1000, [[0, '#fde68a'], [1, '#f59e0b']]);
    rr(ctx, 0, 1000, W, 920, 0, '#b45309');
    ctx.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 5; i += 1) ctx.fillRect(i * 230 - 30, 0, 90, 1000);
    const x = lerp(1080, 760, ease(t / 14));
    ctx.save(); ctx.globalAlpha = 0.85; ctx.translate(x, 1000);
    ctx.transform(1, 0, 0.62, -0.55, 0, 0); // projeta a figura deitada no chão, para a esquerda
    person(ctx, 0, 0, 760, -t * 4, { dir: -1, shirt: '#1a0f05', pants: '#1a0f05', skin: '#1a0f05', hair: '#1a0f05', shoe: '#1a0f05' });
    ctx.restore();
  },
  // 14: pessoa parada na porta, dá o primeiro passo
  s14(ctx, t) {
    vgrad(ctx, 0, H, [[0, '#101a15'], [1, '#08100c']]);
    const g = ctx.createLinearGradient(0, 330, 0, 1040);
    g.addColorStop(0, '#fde68a'); g.addColorStop(1, '#86efac');
    rr(ctx, 300, 330, 480, 710, 8, '#2a1f17');
    ctx.fillStyle = g; ctx.fillRect(320, 350, 440, 690);
    rr(ctx, 0, 1040, W, 880, 0, '#0c1410');
    const k = ease((t - 6.5) / 5);
    const sc = lerp(1, 0.62, k);
    person(ctx, 540, lerp(1330, 1050, k), 520 * sc, (t - 6.5) * 6, { back: true, still: t < 6.5 || k >= 1, shirt: '#22c55e', pants: '#1e293b' });
  },
};
