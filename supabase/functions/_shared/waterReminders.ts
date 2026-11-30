// Janela e ritmo dos lembretes de água. Mantenha em sincronia com app-react/src/lib/waterPlus.js
// (o servidor é Deno e o app é Vite: duplicado de propósito; o teste de paridade do app
// garante o mesmo resultado nos dois).
export const WATER_REMINDER_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];

type Meta = Record<string, unknown> | null | undefined;
export type WaterPrefs = { from: number | null; to: number | null; onlyBehind: boolean };

const hourOf = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 6 && n <= 22 ? n : null;
};

export function readWaterPrefs(meta: Meta): WaterPrefs {
  let from = hourOf(meta?.waterFrom);
  let to = hourOf(meta?.waterTo);
  if (from != null && to != null && from > to) { from = null; to = null; }
  return { from, to, onlyBehind: meta?.waterOnlyBehind === true };
}

export function waterTimesFor(prefs: WaterPrefs): string[] {
  return WATER_REMINDER_TIMES.filter((time) => {
    const h = Number(time.slice(0, 2));
    return (prefs.from == null || h >= prefs.from) && (prefs.to == null || h <= prefs.to);
  });
}

// Fração da meta que já deveria estar bebida naquele horário (linear das 8h às 21h).
export function expectedWaterFraction(time: string): number {
  const h = Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
  return Math.min(1, Math.max(0, (h - 8) / 13));
}

export function shouldRemindWater(time: string, currentMl: number, goalMl: number, prefs: WaterPrefs): boolean {
  if (!waterTimesFor(prefs).includes(time)) return false;
  if (currentMl >= goalMl) return false;
  if (prefs.onlyBehind && currentMl >= goalMl * expectedWaterFraction(time)) return false;
  return true;
}
