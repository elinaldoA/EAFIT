// Horário silencioso ("não perturbe"): faixa de horas, na conta (quietFrom e quietTo, 0 a 23),
// em que lembretes e incentivos automáticos não chegam. A hora final não entra: das 22 às 7
// silencia de 22h00 até 6h59, e o aviso das 7h chega. Atravessa a meia-noite quando from > to.
// Mantenha em sincronia com app-react/src/lib/quietHours.js (o servidor é Deno e o app é Vite:
// duplicado de propósito; o teste de paridade do app garante o mesmo resultado).
export type Quiet = { from: number; to: number };

const hourOf = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
};

export function readQuiet(meta: Record<string, unknown> | null | undefined): Quiet | null {
  const from = hourOf(meta?.quietFrom);
  const to = hourOf(meta?.quietTo);
  if (from === null || to === null || from === to) return null;
  return { from, to };
}

export function isQuietHour(quiet: Quiet | null | undefined, hour: number): boolean {
  if (!quiet) return false;
  return quiet.from < quiet.to
    ? hour >= quiet.from && hour < quiet.to
    : hour >= quiet.from || hour < quiet.to;
}
