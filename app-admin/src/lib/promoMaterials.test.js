import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), rpc: vi.fn() }));
vi.mock('./supabase', () => ({
  db: {
    storage: { from: () => ({ upload: h.upload, remove: h.remove }) },
    rpc: h.rpc,
  },
}));

import {
  storagePathFor, validatePromoFile, formatSize, uploadPromoMaterial, removePromoMaterial, partnerTitle, formatHint, sendMediaToPartners,
} from './promoMaterials';

const file = (name, type, size = 1000) => ({ name, type, size });

beforeEach(() => {
  Object.values(h).forEach(fn => fn.mockReset().mockResolvedValue({ error: null }));
});

describe('promoMaterials (admin)', () => {
  it('caminho sem acento nem espaço, com data na frente', () => {
    expect(storagePathFor(file('Logo EAFIT (fundo escuro).PNG', 'image/png'), 123)).toBe('123-logo-eafit-fundo-escuro.png');
    expect(storagePathFor(file('Vídeo', 'video/mp4'), 5)).toBe('5-video');
  });

  it('valida formato e tamanho iguais aos do bucket', () => {
    expect(validatePromoFile(null)).toBe('Escolha um arquivo.');
    expect(validatePromoFile(file('a.exe', 'application/x-msdownload'))).toMatch(/Formato não aceito/);
    expect(validatePromoFile(file('a.mp4', 'video/mp4', 51 * 1024 * 1024))).toMatch(/50 MB/);
    expect(validatePromoFile(file('a.pdf', 'application/pdf'))).toBe('');
  });

  it('formata o tamanho', () => {
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(3.5 * 1024 * 1024)).toBe('3,5 MB');
  });

  it('sobe o arquivo, grava a linha e registra na auditoria', async () => {
    await uploadPromoMaterial({ title: ' Logo ', description: ' PNG ', audience: 'embaixador', file: file('logo.png', 'image/png'), adminId: 'adm' });
    expect(h.upload).toHaveBeenCalled();
    // Linha e auditoria saem numa RPC só; o navegador não grava mais o log.
    expect(h.rpc).toHaveBeenCalledWith('admin_add_promo_material', expect.objectContaining({
      p_title: 'Logo', p_description: 'PNG', p_file_name: 'logo.png', p_audience: 'embaixador', p_campaign_id: null, p_source_media_id: null,
    }));
  });

  it('se a linha falhar, apaga o arquivo enviado', async () => {
    h.rpc.mockResolvedValue({ error: new Error('rls') });
    await expect(uploadPromoMaterial({ title: 'x', description: '', file: file('a.png', 'image/png'), adminId: 'adm' })).rejects.toThrow('rls');
    expect(h.remove).toHaveBeenCalled();
  });

  it('título e formato sugeridos a partir da mídia do Marketing', () => {
    expect(partnerTitle('Reels · Liga do mês')).toBe('Liga do mês');
    expect(partnerTitle('Story · Bateu recorde?')).toBe('Bateu recorde?');
    expect(partnerTitle('Post 4:5 · Treino de hoje')).toBe('Treino de hoje');
    expect(formatHint({ kind: 'video', width: 1080, height: 1920 })).toBe('Vídeo vertical (Reels, TikTok, stories)');
    expect(formatHint({ kind: 'image', width: 1080, height: 1920 })).toBe('Imagem vertical para stories');
    expect(formatHint({ kind: 'image', width: 1080, height: 1350 })).toBe('Imagem 4:5 para o feed');
  });

  it('envia a mídia da biblioteca aos parceiros com texto pronto e origem', async () => {
    const blob = new Blob(['x'], { type: 'video/mp4' });
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) });
    const media = { id: 'mm1', kind: 'video', url: 'https://cdn/123-reels-liga.mp4', storage_path: '123-reels-liga.mp4' };
    await sendMediaToPartners({ media, title: 'Liga do mês', description: 'Vídeo', audience: 'todos', caption: ' Bora? ', adminId: 'adm', fetchFn });
    expect(fetchFn).toHaveBeenCalledWith('https://cdn/123-reels-liga.mp4');
    expect(h.rpc).toHaveBeenCalledWith('admin_add_promo_material', expect.objectContaining({
      p_title: 'Liga do mês', p_file_name: 'reels-liga.mp4', p_mime_type: 'video/mp4', p_caption: 'Bora?', p_source_media_id: 'mm1', p_audience: 'todos',
    }));
  });

  it('remove a linha e o arquivo', async () => {
    await removePromoMaterial({ item: { id: 'm1', title: 'Logo', storage_path: 'p.png' }, adminId: 'adm' });
    expect(h.rpc).toHaveBeenCalledWith('admin_remove_promo_material', { p_id: 'm1' });
    expect(h.remove).toHaveBeenCalledWith(['p.png']);
  });
});
