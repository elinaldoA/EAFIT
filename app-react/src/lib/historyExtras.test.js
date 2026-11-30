import { describe, it, expect } from 'vitest';
import { groupExerciseHits, likePattern, yearOverview, monthDeltas, searchExerciseHistory } from './workoutHistory';

describe('groupExerciseHits', () => {
  it('uma linha por dia e exercício, com a melhor série; mais recente primeiro', () => {
    const rows = [
      { exercise_name: 'Supino reto', carga: '60', reps: '10', workout_date: '2026-09-01' },
      { exercise_name: 'Supino reto', carga: '70', reps: '6', workout_date: '2026-09-01' },
      { exercise_name: 'Supino reto', carga: '70', reps: '8', workout_date: '2026-09-01' },
      { exercise_name: 'Supino inclinado', carga: '40', reps: '10', workout_date: '2026-09-01' },
      { exercise_name: 'Supino reto', carga: '72.5', reps: '5', workout_date: '2026-09-20' },
    ];
    const out = groupExerciseHits(rows);
    expect(out.map(r => `${r.date} ${r.exercise}`)).toEqual(['2026-09-20 Supino reto', '2026-09-01 Supino inclinado', '2026-09-01 Supino reto']);
    expect(out[2]).toMatchObject({ carga: 70, reps: 8, sets: 3 });
  });
  it('exercício sem carga guarda só as reps; linha sem data é descartada', () => {
    const out = groupExerciseHits([
      { exercise_name: 'Flexão', carga: null, reps: '12', workout_date: '2026-09-01' },
      { exercise_name: 'Flexão', carga: null, reps: '15', workout_date: '2026-09-01' },
      { exercise_name: 'Flexão', carga: null, reps: '15' },
    ]);
    expect(out).toEqual([{ date: '2026-09-01', exercise: 'Flexão', sets: 2, carga: null, reps: 15 }]);
    expect(groupExerciseHits(null)).toEqual([]);
  });
});

describe('likePattern', () => {
  it('trata o texto como texto, sem curingas', () => {
    expect(likePattern(' supino ')).toBe('%supino%');
    expect(likePattern('100%_x')).toBe('%100\\%\\_x%');
    expect(likePattern(null)).toBe('%%');
  });
});

describe('searchExerciseHistory', () => {
  it('menos de 2 letras não consulta o banco', async () => {
    expect(await searchExerciseHistory('u1', 's')).toEqual([]);
    expect(await searchExerciseHistory('u1', '  ')).toEqual([]);
  });
});

describe('yearOverview', () => {
  it('treinos concluídos e tempo por mês, só do ano pedido', () => {
    const rows = [
      { workout_date: '2026-01-05', completed: true, duration_seconds: 3600 },
      { workout_date: '2026-01-07', completed: true, duration_seconds: 1800 },
      { workout_date: '2026-01-09', completed: false, duration_seconds: 100 },
      { workout_date: '2026-12-31', completed: true, duration_seconds: null },
      { workout_date: '2025-12-31', completed: true, duration_seconds: 10 },
    ];
    const m = yearOverview(rows, 2026);
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ treinos: 2, seconds: 5400 });
    expect(m[11]).toEqual({ treinos: 1, seconds: 0 });
    expect(m[5]).toEqual({ treinos: 0, seconds: 0 });
    expect(yearOverview(null, 2026).every(x => x.treinos === 0)).toBe(true);
  });
});

describe('monthDeltas', () => {
  const cur = { treinos: 12, seconds: 36000, sets: 200, volume: 20000 };
  it('compara com o mês anterior em diferença e %', () => {
    const d = monthDeltas(cur, { treinos: 10, seconds: 40000, sets: 200, volume: 10000 });
    expect(d.treinos).toEqual({ diff: 2, pct: 20 });
    expect(d.seconds).toEqual({ diff: -4000, pct: -10 });
    expect(d.sets).toEqual({ diff: 0, pct: 0 });
    expect(d.volume).toEqual({ diff: 10000, pct: 100 });
  });
  it('sem mês anterior com treino: sem comparação', () => {
    expect(monthDeltas(cur, null)).toBeNull();
    expect(monthDeltas(cur, { treinos: 0, seconds: 0, sets: 0, volume: 0 })).toBeNull();
  });
  it('indicador anterior zerado: sem %', () => {
    expect(monthDeltas(cur, { treinos: 5, seconds: 0, sets: 10, volume: 0 }).seconds.pct).toBeNull();
  });
});
