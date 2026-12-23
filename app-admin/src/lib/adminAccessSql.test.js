import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
vi.mock('./supabase', () => ({ db: {} }));
import { EXTRA_AREAS } from './adminAccess';

// Paridade: EXTRA_AREAS = constraint de admin_access = admin_validate_access.
const root = resolve(__dirname, '../../../supabase');
const read = p => readFileSync(resolve(root, p), 'utf8');
const listIn = (sql, re) => [...re.exec(sql)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);

describe('áreas extras: app e banco', () => {
  it('constraint e admin_validate_access aceitam as mesmas áreas do painel', () => {
    const constraint = listIn(read('migrations/20261222010000_marketing.sql'), /extra_areas <@ array\[([^\]]+)\]/);
    const validate = listIn(read('migrations/20270419010000_admin_access_rpcs.sql'), /p_extra <@ array\[([^\]]+)\]/);
    expect(constraint).toEqual(EXTRA_AREAS);
    expect(validate).toEqual(EXTRA_AREAS);
  });
});

describe('lockdown pendente', () => {
  it('fica em supabase/migrations com timestamp novo, não em pending', () => {
    expect(existsSync(resolve(root, 'migrations/20270422010000_admin_direct_writes_lockdown.sql'))).toBe(true);
    expect(existsSync(resolve(root, 'pending/admin_direct_writes_lockdown.sql'))).toBe(false);
  });
  it('revoga escrita, fecha profiles e admin_access', () => {
    const s = read('migrations/20270422010000_admin_direct_writes_lockdown.sql');
    expect(s).toMatch(/revoke insert, update, delete on public\.app_settings, public\.exercise_media, public\.promo_materials, public\.partner_campaigns from anon, authenticated;/);
    expect(s).toMatch(/drop policy if exists "profiles_delete_m"/);
    const prof = s.slice(s.indexOf('create policy "profiles_insert_m"'));
    expect(prof.match(/create policy "profiles_(insert|update)_m"[\s\S]*?;/g).join('')).not.toMatch(/admin_can/);
    for (const p of ['insert', 'update', 'delete']) expect(s).toContain(`drop policy if exists "admin_access_${p}_m"`);
    expect(s).toMatch(/revoke insert, update, delete on public\.admin_access from anon, authenticated;/);
    expect(s).toMatch(/coalesce\(new\.admin_role, 'leitura'\) <> 'leitura'/);
  });
  it('revoga delete em profiles da API', () => {
    expect(read('migrations/20270422010000_admin_direct_writes_lockdown.sql')).toMatch(/revoke delete on public\.profiles from anon, authenticated;/);
  });
});

describe('admin_set_is_admin: remoção zera papel e áreas', () => {
  const f = read('migrations/20270421020000_admin_set_is_admin_reset_on_remove.sql');
  it('mantém assinatura, definer, search_path, lock, MFA, último superadmin e grants', () => {
    expect(f).toMatch(/create or replace function public\.admin_set_is_admin\(p_target uuid, p_on boolean\)/);
    expect(f).toMatch(/security definer\s+set search_path = public/);
    expect(f).toContain("pg_advisory_xact_lock(hashtext('eafit_superadmins'))");
    expect(f).toContain('require_recent_mfa()');
    expect(f).toContain('last_superadmin');
    expect(f).toMatch(/grant execute on function public\.admin_set_is_admin\(uuid, boolean\) to authenticated;/);
  });
  it('ao remover, volta a leitura, apaga admin_access e loga o papel anterior', () => {
    expect(f).toMatch(/set is_admin = false, admin_role = 'leitura' where id = p_target/);
    expect(f).toMatch(/delete from public\.admin_access where admin_id = p_target/);
    expect(f).toMatch(/jsonb_build_object\('role', v_role, 'extraAreas'/);
  });
});

describe('workouts e exercise_sets só do dono', () => {
  const s = read('migrations/20270423010000_workouts_sets_owner_only_writes.sql').split('\n').filter(l => !l.startsWith('--')).join('\n');
  it('não usa admin_can nas escritas e mantém o dono', () => {
    expect(s).not.toMatch(/admin_can/);
    expect(s).toMatch(/create policy "workouts_insert_m"/);
    expect(s).toMatch(/create policy "exercise_sets_update_m"/);
    expect(s).toMatch(/drop policy if exists "exercise_sets_delete_m"/);
  });
});

describe('workout_plans só do dono', () => {
  const s = read('migrations/20270424010000_workout_plans_owner_only_writes.sql').split('\n').filter(l => !l.startsWith('--')).join('\n');
  it('não usa admin_can nas escritas e mantém o dono', () => {
    expect(s).not.toMatch(/admin_can/);
    expect(s).toMatch(/create policy "workout_plans_insert_m"/);
    expect(s).toMatch(/create policy "workout_plans_update_m"/);
    expect(s).toMatch(/create policy "workout_plans_delete_m"/);
  });
});
