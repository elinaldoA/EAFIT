import { describe, it, expect, vi, beforeEach } from 'vitest';

// O painel não grava mais em admin_audit_log: cada ação chama a RPC que muda e
// audita na mesma transação (migration 20270420010000_admin_audit_via_rpc).
const h = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), upload: vi.fn(), remove: vi.fn() }));
vi.mock('./supabase', () => ({
  db: {
    rpc: h.rpc,
    from: h.from,
    storage: { from: () => ({ upload: h.upload, remove: h.remove, getPublicUrl: () => ({ data: { publicUrl: 'u' } }) }) },
  },
}));

import { saveSetting } from './appSettings';
import { uploadExerciseMedia, removeExerciseMedia } from './exerciseMedia';
import { saveCampaign, deleteCampaign } from './partnerCampaigns';

beforeEach(() => {
  vi.clearAllMocks();
  h.rpc.mockResolvedValue({ data: null, error: null });
  h.upload.mockResolvedValue({ error: null });
  h.remove.mockResolvedValue({ error: null });
});

describe('auditoria por RPC', () => {
  it('saveSetting chama admin_save_setting e não toca em tabelas', async () => {
    await saveSetting('flags', { a: true }, 'adm1');
    expect(h.rpc).toHaveBeenCalledWith('admin_save_setting', { p_key: 'flags', p_value: { a: true } });
    expect(h.from).not.toHaveBeenCalled();
  });

  it('saveSetting propaga o erro da RPC (ex.: código do autenticador)', async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error('reauth_required') });
    await expect(saveSetting('maintenance', { enabled: true }, 'adm1')).rejects.toThrow('reauth_required');
  });

  it('mídia de exercício: salva e remove por RPC; erro na RPC apaga o arquivo órfão', async () => {
    const file = { name: 'a.mp4', type: 'video/mp4', size: 10 };
    await uploadExerciseMedia({ nome: 'Supino', file, previousPath: 'velho.gif', adminId: 'adm1' });
    expect(h.rpc).toHaveBeenCalledWith('admin_save_exercise_media', expect.objectContaining({ p_nome: 'Supino' }));
    expect(h.remove).toHaveBeenCalledWith(['velho.gif']);

    await removeExerciseMedia({ nome: 'Supino', path: 'p.gif', adminId: 'adm1' });
    expect(h.rpc).toHaveBeenCalledWith('admin_remove_exercise_media', { p_nome: 'Supino' });

    h.rpc.mockResolvedValue({ data: null, error: new Error('rls') });
    h.remove.mockClear();
    await expect(uploadExerciseMedia({ nome: 'X', file, adminId: 'adm1' })).rejects.toThrow('rls');
    expect(h.remove).toHaveBeenCalledTimes(1);
  });

  it('campanha: cria, publica e apaga por RPC', async () => {
    h.rpc.mockResolvedValue({ data: { id: 'c1', slug: 'liga' }, error: null });
    const d = { title: ' Liga ', slug: 'liga', description: '', caption: '', goal: '', audiences: ['personal'], startsOn: '2026-12-01', endsOn: '' };
    await saveCampaign(d, 'adm1', true);
    expect(h.rpc).toHaveBeenCalledWith('admin_save_partner_campaign', {
      p_id: null,
      p_fields: expect.objectContaining({ title: 'Liga', slug: 'liga', audiences: ['personal'], starts_on: '2026-12-01', ends_on: null }),
      p_publish: true,
    });
    await saveCampaign({ ...d, id: 'c1' }, 'adm1', undefined);
    expect(h.rpc).toHaveBeenLastCalledWith('admin_save_partner_campaign', expect.objectContaining({ p_id: 'c1', p_publish: null }));

    h.rpc.mockResolvedValue({ data: ['a.png', 'b.pdf'], error: null });
    await deleteCampaign({ id: 'c1', slug: 'liga', title: 'Liga' }, 'adm1');
    expect(h.rpc).toHaveBeenLastCalledWith('admin_delete_partner_campaign', { p_id: 'c1' });
    expect(h.remove).toHaveBeenCalledWith(['a.png', 'b.pdf']);
  });

  it('campanha: endereço repetido vira mensagem amigável', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } });
    await expect(saveCampaign({ title: 'x', slug: 'liga', description: '', caption: '', goal: '', audiences: ['personal'], startsOn: '2026-12-01', endsOn: '' }, 'adm1'))
      .rejects.toThrow(/Já existe uma campanha/);
  });
});
