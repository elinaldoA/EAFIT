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
  it('fica em supabase/pending e não em migrations', () => {
    expect(existsSync(resolve(root, 'pending/admin_direct_writes_lockdown.sql'))).toBe(true);
    expect(existsSync(resolve(root, 'migrations/20270420020000_admin_direct_writes_lockdown.sql'))).toBe(false);
  });
  it('revoga escrita, fecha profiles e admin_access', () => {
    const s = read('pending/admin_direct_writes_lockdown.sql');
    expect(s).toMatch(/revoke insert, update, delete on public\.app_settings, public\.exercise_media, public\.promo_materials, public\.partner_campaigns from anon, authenticated;/);
    expect(s).toMatch(/drop policy if exists "profiles_delete_m"/);
    const prof = s.slice(s.indexOf('create policy "profiles_insert_m"'));
    expect(prof.match(/create policy "profiles_(insert|update)_m"[\s\S]*?;/g).join('')).not.toMatch(/admin_can/);
    for (const p of ['insert', 'update', 'delete']) expect(s).toContain(`drop policy if exists "admin_access_${p}_m"`);
    expect(s).toMatch(/revoke insert, update, delete on public\.admin_access from anon, authenticated;/);
    expect(s).toMatch(/coalesce\(new\.admin_role, 'leitura'\) <> 'leitura'/);
  });
});
