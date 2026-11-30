// Horário silencioso ("não perturbe"): faixa de horas, na conta (quietFrom e quietTo, 0 a 23),
// em que lembretes e incentivos automáticos não chegam. A hora final não entra: das 22 às 7
// silencia de 22h00 até 6h59, e o aviso das 7h chega. Atravessa a meia-noite quando from > to.
// Mantenha em sincronia com supabase/functions/_shared/quietHours.ts (Deno e Vite não
// compartilham módulos; quietHours.parity.test.js garante o mesmo resultado).

const hourOf = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
};

// { from, to } ou null (sem horário silencioso, ou faixa torta: início igual ao fim).
export function readQuiet(md = {}) {
  const from = hourOf(md?.quietFrom);
  const to = hourOf(md?.quietTo);
  if (from === null || to === null || from === to) return null;
  return { from, to };
}

export function isQuietHour(quiet, hour) {
  if (!quiet) return false;
  return quiet.from < quiet.to
    ? hour >= quiet.from && hour < quiet.to
    : hour >= quiet.from || hour < quiet.to;
}

// 'HH:MM' → hora inteira.
export const hourOfTime = time => Number(String(time).slice(0, 2));

export const isQuietAt = (md, time) => isQuietHour(readQuiet(md), hourOfTime(time));
