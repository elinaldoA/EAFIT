import { describe, it, expect } from 'vitest';
import { pushTargetKey, kindTargetKey, NAV_TARGETS, FEEDBACK_REPLY_TITLE } from './pushTarget';

describe('pushTargetKey', () => {
  it('cada tag de push leva à tela do assunto', () => {
    const cases = {
      'water-2026-10-08-10:00': 'agua',
      'streak-risk-2026-10-08': 'treino',
      'inactivity-2026-10-08': 'treino',
      'weekly-summary-2026-10-08': 'semana',
      'supp-2026-12-01-abc-08:00': 'suplementos',
      'supp-abc': 'suplementos',
      'injection-2026-12-01': 'suplementos',
      'injection-weekly': 'suplementos',
      'weight-update-2026-10-08': 'peso',
      'discomfort-followup-12': 'recordes',
      'pr-Supino Reto': 'recordes',
      'badge-first': 'recordes',
      'meal-2026-12-01-almoco': 'nutricao',
      'protein-gap-2026-12-01': 'nutricao',
      'nutrition-week-2026-12-01': 'nutricao',
      'fasting-goal': 'nutricao',
      'friend-nudge-abc': 'amigos',
      'friend-nudge-corrida-abc': 'desafios',
      'friend-nudge-caminhada-abc': 'desafios',
      'friend-nudge-ciclismo-abc': 'desafios',
      'water-local': 'agua',
      'sleep-winddown': 'sono',
      'sleep-log-2026-12-12': 'sono',
      'sleep-log': 'sono',
      'breath-2026-12-02': 'sono',
      'breath-reminder': 'sono',
      'appt-abc-day': 'aula',
      'appt-response-abc': 'personal_alunos',
      'trainer-reply-u1': 'personal_recados',
      'trainer-message': 'treino',
      'trainer-alerts-2026-10-08-9': 'personal_alunos',
      'trainer-weekly-2026-41': 'personal_alunos',
      'engagement-workout_today-2026-10-08': 'treino',
      'engagement-first_workout_late-2026-10-08': 'treino',
      'engagement-invite_friends-2026-10-08': 'amigos',
      'engagement-run_week-2026-11-09': 'corrida',
      'engagement-run_streak-2026-11-08': 'gravar',
      'program-signups-2026-10-20-9': 'programa',
      'influencer-signups-2026-10-20-9': 'programa',
      'program-message': 'programa_recados',
      'influencer-message': 'programa_recados',
      'workout-water': 'treino',
      'charge-abc-due': 'cobranca',
      'charge-late-2026-12-02': 'personal_alunos',
      'engagement-dormant-2026-12-02': 'treino',
      'engagement-run_today-2026-12-02': 'gravar',
    };
    for (const [tag, key] of Object.entries(cases)) expect(pushTargetKey({ tag }), tag).toBe(key);
  });

  it('toda chave devolvida tem destino definido', () => {
    const keys = ['agua', 'treino', 'semana', 'peso', 'recordes', 'aula', 'personal_alunos', 'personal_recados', 'amigos', 'feedback', 'programa', 'programa_recados', 'cobranca', 'sono', 'suplementos', 'nutricao', 'corrida', 'gravar', 'pedalar', 'desafios'];
    for (const key of keys) expect(NAV_TARGETS[key]?.tab, key).toBeTruthy();
  });

  it('todo lembrete automático cadastrado (engagement_rules.kind) abre uma tela', () => {
    const kinds = [
      'comeback', 'dormant', 'first_workout', 'first_workout_late', 'invite_friends', 'no_plan', 'plan_expiring',
      'progress_photo', 'protein_today', 'run_comeback', 'run_first', 'run_goal', 'run_streak', 'run_today',
      'run_week', 'second_workout', 'weekly_goal', 'workout_today',
      'bike_comeback', 'bike_first', 'bike_goal', 'bike_week',
    ];
    for (const kind of kinds) expect(NAV_TARGETS[kindTargetKey(kind)]?.tab, kind).toBeTruthy();
  });

  it('resposta de feedback é reconhecida pelo título', () => {
    expect(pushTargetKey({ title: FEEDBACK_REPLY_TITLE })).toBe('feedback');
  });

  it('comunicado comum, tag desconhecida ou nada: sem destino', () => {
    expect(pushTargetKey({ title: 'Novidade no app' })).toBeNull();
    expect(pushTargetKey({ tag: 'qualquer-coisa' })).toBeNull();
    expect(pushTargetKey({ tag: 'engagement-tipo_novo-2026-10-08' })).toBeNull();
    expect(pushTargetKey()).toBeNull();
  });
});

describe('kindTargetKey', () => {
  it('separa o convite de amigos dos lembretes de treino', () => {
    expect(kindTargetKey('invite_friends')).toBe('amigos');
    expect(kindTargetKey('plan_expiring')).toBe('treino');
    expect(kindTargetKey('protein_today')).toBe('nutricao');
    expect(kindTargetKey('progress_photo')).toBe('peso');
    expect(kindTargetKey('run_week')).toBe('corrida');
    expect(kindTargetKey('run_goal')).toBe('corrida');
    for (const kind of ['run_first', 'run_streak', 'run_comeback']) expect(kindTargetKey(kind)).toBe('gravar');
    expect(kindTargetKey('run_challenge')).toBe('desafios');
    expect(kindTargetKey('aviso')).toBeNull();
  });

  it('tag dos avisos de desafio abre a aba Desafios do Run', () => {
    expect(pushTargetKey({ tag: 'run-challenge-new-2026-11-19' })).toBe('desafios');
    expect(pushTargetKey({ tag: 'run-challenge-pass-abc-2026-11-19' })).toBe('desafios');
  });
});

describe('kindTargetKey (copias no app dos e-mails)', () => {
  it('resumo semanal, boas-vindas e convite pra voltar levam a uma tela', () => {
    expect(kindTargetKey('weekly_summary')).toBe('semana');
    expect(kindTargetKey('welcome')).toBe('treino');
    expect(kindTargetKey('comeback')).toBe('treino');
  });
});

describe('destino dos lembretes de suplemento e injetável', () => {
  it('o toque abre a aba Suplementos', () => {
    expect(NAV_TARGETS.suplementos).toEqual({ mode: 'aluno', tab: 'suplementos' });
  });
});

describe('avisos de sequência, meta e desafios do Walk e do Bike', () => {
  it('cada um abre a sua tela', () => {
    expect(kindTargetKey('walk_streak')).toBe('caminhar');
    expect(kindTargetKey('walk_goal')).toBe('corrida');
    expect(kindTargetKey('bike_streak')).toBe('pedalar');
    expect(kindTargetKey('walk_challenge')).toBe('desafios');
    expect(pushTargetKey({ tag: 'walk-challenge-new-abc-2027-01-02' })).toBe('desafios');
    expect(kindTargetKey('bike_today')).toBe('pedalar');
    expect(kindTargetKey('ride_challenge')).toBe('desafios');
    expect(pushTargetKey({ tag: 'ride-challenge-pass-abc-2027-01-02' })).toBe('desafios');
  });
});
