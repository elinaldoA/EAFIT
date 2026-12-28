import { describe, it, expect } from 'vitest';
import { notifyLevelOf, levelAllows, isNotifyEnabled, BASIC_NOTIFY_KEYS, NOTIFY_LEVELS } from './notifications';
import * as server from '../../../supabase/functions/_shared/notifyLevel.ts';

describe('central de notificações', () => {
  it('sem nível gravado vale "tudo"', () => {
    expect(notifyLevelOf({})).toBe('all');
    expect(notifyLevelOf(null)).toBe('all');
    expect(notifyLevelOf({ notifyLevel: 'lixo' })).toBe('all');
    expect(notifyLevelOf({ notifyLevel: 'basic' })).toBe('basic');
    expect(notifyLevelOf({ notifyLevel: 'none' })).toBe('none');
  });

  it('básico deixa só o essencial; nenhuma bloqueia tudo', () => {
    expect(isNotifyEnabled({ notifyLevel: 'basic' }, 'notifyWater')).toBe(true);
    expect(isNotifyEnabled({ notifyLevel: 'basic' }, 'notifyMeals')).toBe(false);
    expect(isNotifyEnabled({ notifyLevel: 'none' }, 'notifyWater')).toBe(false);
    expect(isNotifyEnabled({}, 'notifyMeals')).toBe(true);
    // "tudo" é tudo: chave antiga desligada não vale mais
    expect(isNotifyEnabled({ notifyMeals: false }, 'notifyMeals')).toBe(true);
    expect(isNotifyEnabled({ notifyLevel: 'basic' }, 'notifyWorkoutWater')).toBe(true);
    expect(isNotifyEnabled({ notifyLevel: 'basic' }, 'notifySleep')).toBe(false);
  });

  it('o e-mail não depende do nível', () => {
    expect(isNotifyEnabled({ notifyLevel: 'none' }, 'notifyEmail')).toBe(true);
    expect(isNotifyEnabled({ notifyLevel: 'none', notifyEmail: false }, 'notifyEmail')).toBe(false);
  });

  it('servidor e app dão o mesmo resultado', () => {
    expect(server.BASIC_NOTIFY_KEYS).toEqual(BASIC_NOTIFY_KEYS);
    const keys = [...BASIC_NOTIFY_KEYS, 'notifyMeals', 'notifyFriends', 'notifySleep', 'notifyEngagementExtra'];
    for (const level of NOTIFY_LEVELS) {
      expect(server.notifyLevelOf({ notifyLevel: level })).toBe(level);
      for (const key of keys) expect(server.levelAllows(level, key)).toBe(levelAllows(level, key));
    }
    expect(server.levelAllows(undefined, 'notifyMeals')).toBe(true);
  });

  it('no básico saem os incentivos de todos os módulos, não os resumos da semana', () => {
    for (const kind of ['workout_today', 'run_today', 'walk_today', 'walk_streak', 'walk_goal', 'bike_goal', 'bike_first', 'bike_streak', 'bike_today']) {
      expect(server.levelAllows('basic', server.engagementKey(kind)), kind).toBe(true);
    }
    for (const kind of ['run_week', 'walk_week', 'bike_week', 'protein_today']) {
      expect(server.levelAllows('basic', server.engagementKey(kind)), kind).toBe(false);
    }
  });
});
