// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { lib } = vi.hoisted(() => ({
  lib: {
    fetchAccounts: vi.fn(), fetchMedia: vi.fn(), fetchPosts: vi.fn(), createPost: vi.fn(), runPost: vi.fn(), deletePost: vi.fn(),
    cancelPost: vi.fn(), retryTarget: vi.fn(), startConnect: vi.fn(), disconnectAccount: vi.fn(),
    fetchComments: vi.fn(), syncComments: vi.fn(), replyComment: vi.fn(), hideComment: vi.fn(), fetchTikTokCreator: vi.fn(),
    fetchAutoReply: vi.fn(), setAutoReplyEnabled: vi.fn(), saveReplyRule: vi.fn(),
    fetchAutopost: vi.fn(), setAutopostEnabled: vi.fn(),
    fetchMetrics: vi.fn(), refreshMetrics: vi.fn(), fetchAds: vi.fn(), fetchAdsConversion: vi.fn(), fetchScheduledPosts: vi.fn(), fetchConversion: vi.fn(), fetchContentConversion: vi.fn(),
    uploadMedia: vi.fn(), editPost: vi.fn(), deleteExternalPost: vi.fn(), editExternalPost: vi.fn(),
    fetchMediaInUse: vi.fn(), removeMediaBatch: vi.fn(), updateQueueCaption: vi.fn(), moveQueueItem: vi.fn(), removeQueueItem: vi.fn(), restoreQueueItem: vi.fn(), addQueueItem: vi.fn(),
  },
}));
vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useAdminAuth', () => ({ useAdminAuth: () => ({ adminUser: { id: 'admin-1' } }) }));
const { reelVideo } = vi.hoisted(() => ({ reelVideo: { renderReel: vi.fn(), renderStory: vi.fn(), canRenderReels: vi.fn(() => true) } }));
vi.mock('../lib/reelVideo', () => reelVideo);
vi.mock('../lib/marketing', async orig => ({ ...(await orig()), ...lib }));

import MarketingPublish from './MarketingPublish';
import MarketingAccounts from './MarketingAccounts';
import MarketingComments from './MarketingComments';
import MarketingResults from './MarketingResults';
import MarketingMedia from './MarketingMedia';
import { synthTrack } from '../lib/reelAudio';
import { DURATION, FPS, STORY_DROP, STORY_DURATION, STORY_VARIANTS, drawReelFrame, drawStoryFrame } from '../lib/reelRender';
import {
  EMPTY_TIKTOK, countHashtags, exerciseVideoList, fillReply, finalCaption, firstName, tiktokLabel, tiktokPayload, validatePost, wrapLines, nextAutopostSlots, autopostSchedule, publishableNow, laneKey, splitCaption, brtDay, averageByKind, conversionRate, postScore, queuePosition, seasonOnDay, laneLabel, laneWhen, AUTOPOST_LANES, autopostTheme, adSignups, bestTimes, hashtagStats, promoCandidates, trendingPosts, weeklySummary,
} from '../lib/marketing';

const wrap = (ui, path = '/') => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

const FB = { id: 'a1', platform: 'facebook', name: 'EAFIT', username: null, status: 'ok', parent_id: null, connected_at: '2026-10-30T10:00:00Z' };
const IG = { id: 'a2', platform: 'instagram', name: 'EAFIT', username: 'eafit', status: 'ok', parent_id: 'a1', connected_at: '2026-10-30T10:00:00Z' };
const TT = { id: 'a3', platform: 'tiktok', name: 'EAFIT', username: 'eafitbr', status: 'reconnect', status_detail: 'expirou', parent_id: null, connected_at: '2026-10-30T10:00:00Z' };
const ART = { id: 'm1', kind: 'image', url: 'https://cdn/arte.jpg', title: 'Arte treino', credit: null, storage_path: 'arte.jpg' };

beforeEach(() => {
  vi.clearAllMocks();
  lib.fetchAccounts.mockResolvedValue([FB, IG, TT]);
  lib.fetchMedia.mockResolvedValue([ART]);
  lib.fetchPosts.mockResolvedValue([]);
  lib.fetchScheduledPosts.mockResolvedValue([]);
  lib.createPost.mockResolvedValue('p1');
  lib.runPost.mockResolvedValue({ results: [{ id: 't1', status: 'published' }, { id: 't2', status: 'processing' }] });
  lib.fetchComments.mockResolvedValue([]);
  const pending = [
    { id: 'q1', format: 'feed', caption: 'Primeira linha\nresto\n\nLink na bio\n\n#treino #app', media: [{ url: 'https://x/a.jpg' }] },
    { id: 'q2', format: 'story', caption: '', media: [{ url: 'https://x/b.jpg' }] },
    { id: 'q3', format: 'story', caption: '', media: [{ url: 'https://x/c.jpg' }] },
  ];
  lib.fetchAutopost.mockResolvedValue({ enabled: true, items: pending, pending, skipped: [{ id: 'x' }], posted: 4 });
  lib.setAutopostEnabled.mockResolvedValue();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(cleanup);

describe('lib/marketing', () => {
  it('põe os créditos (sem repetir) no fim da legenda', () => {
    const media = [{ type: 'image', url: 'https://a', credit: 'Vídeo: X · CC BY' }, { type: 'image', url: 'https://b', credit: 'Vídeo: X · CC BY' }];
    expect(finalCaption(' Bora ', media)).toBe('Bora\n\nVídeo: X · CC BY');
    expect(finalCaption('Só texto', [])).toBe('Só texto');
    expect(finalCaption('', [{ type: 'video', url: 'https://v', credit: 'C' }])).toBe('C');
    // Republicar: crédito que já está na legenda não duplica.
    expect(finalCaption('Bora\n\nC', [{ type: 'video', url: 'https://v', credit: 'C' }])).toBe('Bora\n\nC');
  });

  it('valida o post como as redes', () => {
    const img = { type: 'image', url: 'https://a' };
    const video = { type: 'video', url: 'https://v' };
    expect(validatePost({ caption: 'oi', media: [], accounts: [] })).toContain('Escolha ao menos uma conta.');
    expect(validatePost({ caption: 'oi', media: [], accounts: [IG] })).toContain('Instagram exige ao menos uma imagem ou vídeo.');
    expect(validatePost({ caption: 'oi', media: [video, img], accounts: [FB] })).toContain('Vídeo vai sozinho no post (sem outras mídias).');
    expect(validatePost({ caption: 'a'.repeat(2201), media: [img], accounts: [IG] }))
      .toContain('Instagram: a legenda (com créditos) passa de 2200 caracteres.');
    expect(validatePost({ caption: 'oi', media: [], accounts: [FB], scheduledAt: '2026-01-01T10:00', now: new Date('2026-06-01') }))
      .toContain('O horário agendado já passou.');
    expect(validatePost({ caption: 'oi', media: [img], accounts: [FB, IG] })).toEqual([]);
  });

  it('TikTok: só um vídeo e nada de story', () => {
    const TK = { platform: 'tiktok' };
    const video = { type: 'video', url: 'https://v' };
    const tiktok = { ...EMPTY_TIKTOK, privacy_level: 'PUBLIC_TO_EVERYONE' };
    expect(validatePost({ caption: 'oi', media: [video], accounts: [TK], tiktok })).toEqual([]);
    expect(validatePost({ caption: 'oi', media: [{ type: 'image', url: 'https://a' }], accounts: [TK], tiktok }))
      .toContain('TikTok: o post precisa ser um único vídeo.');
    expect(validatePost({ caption: '', format: 'story', media: [video], accounts: [TK] }))
      .toContain('TikTok não tem stories pelo painel: desmarque o TikTok.');
  });

  it('YouTube: só um vídeo, legenda até 5000 e nada de story', () => {
    const YT = { platform: 'youtube' };
    const video = { type: 'video', url: 'https://v' };
    expect(validatePost({ caption: 'oi', media: [video], accounts: [YT] })).toEqual([]);
    expect(validatePost({ caption: 'oi', media: [{ type: 'image', url: 'https://a' }], accounts: [YT] }))
      .toContain('YouTube: o post precisa ser um único vídeo.');
    expect(validatePost({ caption: 'a'.repeat(5001), media: [video], accounts: [YT] }))
      .toContain('YouTube: a legenda (com créditos) passa de 5000 caracteres.');
    expect(validatePost({ caption: '', format: 'story', media: [video], accounts: [YT] }))
      .toContain('YouTube não tem stories pelo painel: desmarque o YouTube.');
  });

  it('TikTok: quem pode ver sem padrão, divulgação comercial e duração', () => {
    const TK = { platform: 'tiktok' };
    const video = { type: 'video', url: 'https://v' };
    const v = (tiktok, extra = {}) => validatePost({ caption: 'oi', media: [video], accounts: [TK], tiktok, ...extra });
    expect(v(EMPTY_TIKTOK)).toContain('TikTok: escolha quem pode ver o vídeo.');
    expect(v({ ...EMPTY_TIKTOK, privacy_level: 'SELF_ONLY', commercial: true }))
      .toContain('TikTok: diga se o conteúdo comercial é da sua marca ou de marca parceira.');
    expect(v({ ...EMPTY_TIKTOK, privacy_level: 'SELF_ONLY', commercial: true, brand_content: true }))
      .toContain('TikTok: conteúdo de marca não pode ficar como "Somente eu".');
    expect(v({ ...EMPTY_TIKTOK, privacy_level: 'SELF_ONLY' }, { tiktokCreator: { maxDurationSec: 60 }, videoDuration: 90 }))
      .toContain('TikTok: a conta aceita vídeos de até 60 segundos.');
    expect(tiktokPayload({ ...EMPTY_TIKTOK, privacy_level: 'SELF_ONLY', brand_organic: true, allow_comment: true }))
      .toEqual({ privacy_level: 'SELF_ONLY', allow_comment: true, allow_duet: false, allow_stitch: false, brand_organic: false, brand_content: false });
    expect(tiktokLabel({ commercial: true, brand_organic: true })).toBe('Seu vídeo será rotulado como "Conteúdo promocional".');
    expect(tiktokLabel({ commercial: true, brand_organic: true, brand_content: true })).toBe('Seu vídeo será rotulado como "Parceria paga".');
  });

  it('valida o story: uma mídia, sem TikTok e sem crédito obrigatório', () => {
    const img = { type: 'image', url: 'https://a' };
    const story = args => validatePost({ caption: '', format: 'story', ...args });
    expect(story({ media: [img], accounts: [FB, IG] })).toEqual([]);
    expect(story({ media: [img, img], accounts: [IG] })).toContain('Story leva exatamente uma imagem ou um vídeo.');
    expect(story({ media: [img], accounts: [TT] })).toContain('TikTok não tem stories pelo painel: desmarque o TikTok.');
    expect(story({ media: [{ ...img, credit: 'CC BY' }], accounts: [IG] }))
      .toContain('Mídia com crédito obrigatório não pode ir para story (não há legenda para o crédito).');
  });

  it('conta hashtags', () => {
    expect(countHashtags('#treino #açaí e #2026 # nada')).toBe(3);
  });

  it('preenche a resposta pronta com o primeiro nome (ou sem ele)', () => {
    expect(firstName('@bia')).toBe('bia');
    expect(firstName('Ana Souza')).toBe('Ana');
    expect(fillReply('Valeu, {nome}! 💪', 'Ana Souza')).toBe('Valeu, Ana! 💪');
    expect(fillReply('Valeu, {nome}! 💪', '')).toBe('Valeu! 💪');
  });

  it('quebra o título em linhas que cabem', () => {
    const measure = t => t.length * 10;
    expect(wrapLines(measure, 'Treino do dia no seu bolso', 120)).toEqual(['Treino do', 'dia no seu', 'bolso']);
    expect(wrapLines(measure, 'Treino do dia no seu bolso', 120, 2)).toEqual(['Treino do', 'dia no seu']);
  });

  it('lista cada vídeo de exercício uma vez, com crédito e alerta de CC BY-SA', () => {
    const list = exerciseVideoList();
    expect(new Set(list.map(v => v.slug)).size).toBe(list.length);
    const burpee = list.find(v => v.slug === 'burpee');
    expect(burpee).toEqual(expect.objectContaining({ url: 'https://eafit.com.br/app/videos/burpee.mp4', shareAlike: true }));
    expect(burpee.credit).toMatch(/Wikimedia/);
  });
});

describe('MarketingPublish', () => {
  it('publica na hora nas contas ativas com a arte escolhida', async () => {
    wrap(<MarketingPublish />, '/?aba=novo');
    expect(await screen.findByText('Facebook · EAFIT')).toBeTruthy();
    // TikTok precisa reconectar: fica desmarcado e travado.
    expect(screen.getByLabelText(/TikTok · @eafitbr/).disabled).toBe(true);

    fireEvent.change(screen.getByPlaceholderText(/Conte a novidade/), { target: { value: 'Treino novo no app!' } });
    fireEvent.click(await screen.findByRole('button', { name: /Arte treino/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar agora' }));

    await waitFor(() => expect(lib.createPost).toHaveBeenCalledWith({
      caption: 'Treino novo no app!',
      media: [expect.objectContaining({ type: 'image', url: 'https://cdn/arte.jpg' })],
      accountIds: ['a1', 'a2'],
      scheduledAt: null,
      format: 'feed',
      tiktok: null,
    }));
    expect(lib.runPost).toHaveBeenCalledWith('p1');
    expect(await screen.findByText(/Publicado em 1 conta\(s\)\. 1 ainda processando/)).toBeTruthy();
  });

  it('TikTok: mostra a conta, exige escolher quem vê e respeita o que a conta desligou', async () => {
    const TK = { ...TT, id: 'a4', username: 'eafitapp', status: 'ok' };
    lib.fetchAccounts.mockResolvedValue([TK]);
    lib.fetchMedia.mockResolvedValue([{ ...ART, id: 'm2', kind: 'video', url: 'https://cdn/v.mp4', title: 'Reels treino' }]);
    lib.fetchTikTokCreator.mockResolvedValue({
      publicPosts: false,
      creator: {
        nickname: 'EAFIT App', username: 'eafitapp', avatarUrl: '', privacyOptions: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'],
        commentDisabled: false, duetDisabled: true, stitchDisabled: false, maxDurationSec: 600,
      },
    });
    wrap(<MarketingPublish />, '/?aba=novo');
    // Não vem marcado até a auditoria do app no TikTok.
    const chip = await screen.findByLabelText(/TikTok · @eafitapp/);
    expect(chip.checked).toBe(false);
    fireEvent.click(chip);
    expect(await screen.findByText('EAFIT App')).toBeTruthy();
    expect(lib.fetchTikTokCreator).toHaveBeenCalledWith('a4');
    expect(screen.getByLabelText('Dueto').disabled).toBe(true);
    expect(screen.getByLabelText('Comentários').checked).toBe(false);
    expect(screen.getByText(/sai como “Somente eu”/)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Conte a novidade/), { target: { value: 'Treino!' } });
    fireEvent.click(await screen.findByRole('button', { name: /Reels treino/ }));
    expect(screen.getByText('TikTok: escolha quem pode ver o vídeo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publicar agora' }).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Quem pode ver este vídeo'), { target: { value: 'PUBLIC_TO_EVERYONE' } });
    fireEvent.click(screen.getByLabelText('Comentários'));
    fireEvent.click(screen.getByLabelText(/Divulgar conteúdo comercial/));
    fireEvent.click(screen.getByLabelText(/Sua marca/));
    expect(screen.getByText('Seu vídeo será rotulado como "Conteúdo promocional".')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar agora' }));

    await waitFor(() => expect(lib.createPost).toHaveBeenCalledWith(expect.objectContaining({
      accountIds: ['a4'],
      tiktok: expect.objectContaining({ privacy_level: 'PUBLIC_TO_EVERYONE', allow_comment: true, commercial: true, brand_organic: true }),
    })));
  });

  it('agenda um story sem legenda e trava o TikTok', async () => {
    lib.fetchAccounts.mockResolvedValue([FB, IG, { ...TT, status: 'ok' }]);
    wrap(<MarketingPublish />, '/?aba=novo');
    expect(await screen.findByLabelText(/TikTok · @eafitbr/)).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'Story' }));
    expect(screen.getByLabelText(/TikTok · @eafitbr/).checked).toBe(false);
    expect(screen.getByLabelText(/TikTok · @eafitbr/).disabled).toBe(true);
    expect(screen.queryByPlaceholderText(/Conte a novidade/)).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: /Arte treino/ }));
    fireEvent.click(screen.getByLabelText('Agendar'));
    fireEvent.change(screen.getByLabelText('Data e hora'), { target: { value: '2099-11-03T07:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agendar story' }));

    await waitFor(() => expect(lib.createPost).toHaveBeenCalledWith(expect.objectContaining({
      accountIds: ['a1', 'a2'], scheduledAt: '2099-11-03T07:00', format: 'story',
    })));
    expect(lib.runPost).not.toHaveBeenCalled();
    expect(await screen.findByText('Story agendado. Ele sai sozinho no horário.')).toBeTruthy();
  });

  it('não deixa publicar no Instagram sem mídia', async () => {
    wrap(<MarketingPublish />, '/?aba=novo');
    fireEvent.change(await screen.findByPlaceholderText(/Conte a novidade/), { target: { value: 'Só texto' } });
    expect(screen.getByText('Instagram exige ao menos uma imagem ou vídeo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publicar agora' }).disabled).toBe(true);
  });

  it('mostra falha por conta com opção de tentar de novo', async () => {
    lib.fetchPosts.mockResolvedValue([{
      id: 'p9', caption: 'Post antigo', media: [], scheduled_at: null, created_at: '2026-10-30T10:00:00Z',
      targets: [{ id: 't9', account_id: 'a2', status: 'failed', error: 'Imagem fora da proporção' }],
    }]);
    lib.retryTarget.mockResolvedValue();
    lib.runPost.mockResolvedValue({ results: [] });
    wrap(<MarketingPublish />, '/?aba=historico');
    expect(await screen.findByText('Imagem fora da proporção')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(lib.retryTarget).toHaveBeenCalledWith('t9'));
    expect(lib.runPost).toHaveBeenCalledWith('p9');
  });
});

describe('MarketingPublish: excluir', () => {
  const POST = {
    id: 'p7', caption: 'Carrossel', media: [], scheduled_at: null, created_at: '2026-10-30T10:00:00Z',
    targets: [
      { id: 't1', account_id: 'a1', status: 'published', permalink: 'https://fb/p' },
      { id: 't2', account_id: 'a2', status: 'published', permalink: 'https://ig/p' },
    ],
  };

  it('pergunta antes, avisa quantas redes e recarrega a lista', async () => {
    lib.fetchPosts.mockResolvedValue([POST]);
    lib.deletePost.mockResolvedValue({ removed: true, results: [{ ok: true }, { ok: true }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('apagado em 2 rede(s)'));
    await waitFor(() => expect(lib.deletePost).toHaveBeenCalledWith('p7'));
    expect(await screen.findByText('Post excluído.')).toBeTruthy();
    expect(lib.fetchPosts).toHaveBeenCalledTimes(2);
  });

  it('mostra quando alguma rede não excluiu', async () => {
    lib.fetchPosts.mockResolvedValue([POST]);
    lib.deletePost.mockResolvedValue({ removed: false, results: [{ ok: true }, { ok: false, error: 'Não deu para excluir: sem permissão' }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    expect(await screen.findByText(/1 rede\(s\) não excluíram \(Não deu para excluir: sem permissão\)/)).toBeTruthy();
  });

  it('não exclui se o admin desistir', async () => {
    lib.fetchPosts.mockResolvedValue([POST]);
    window.confirm.mockReturnValue(false);
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    expect(lib.deletePost).not.toHaveBeenCalled();
  });
});

describe('MarketingAccounts', () => {
  it('lista as contas, avisa a que precisa reconectar e mostra a volta do OAuth', async () => {
    wrap(<MarketingAccounts />, '/?conectado=Facebook:%20EAFIT');
    expect(screen.getByText('Conectado: Facebook: EAFIT')).toBeTruthy();
    expect(await screen.findAllByText('Ativa')).toHaveLength(2);
    expect(screen.getByText('Reconectar', { selector: '.badge' })).toBeTruthy();
    // Instagram sai junto com a Página: não tem botão próprio.
    expect(screen.getAllByRole('button', { name: 'Desconectar' })).toHaveLength(2);
  });

  it('conectar leva ao login da Meta e mostra erro de configuração', async () => {
    lib.startConnect.mockRejectedValue(new Error('Falta configurar nas Edge Functions: META_APP_ID.'));
    wrap(<MarketingAccounts />);
    fireEvent.click(screen.getByRole('button', { name: 'Conectar Facebook e Instagram' }));
    await waitFor(() => expect(lib.startConnect).toHaveBeenCalledWith('meta'));
    expect(await screen.findByText(/META_APP_ID/)).toBeTruthy();
  });

  it('conecta e reconecta o TikTok pelo provedor próprio', async () => {
    lib.fetchAccounts.mockResolvedValue([{ ...TT, id: 'a4', username: 'eafitapp' }]);
    lib.startConnect.mockResolvedValue();
    wrap(<MarketingAccounts />);
    fireEvent.click(screen.getByRole('button', { name: 'Conectar TikTok' }));
    await waitFor(() => expect(lib.startConnect).toHaveBeenCalledWith('tiktok'));
    expect(await screen.findByText('TikTok')).toBeTruthy();
  });
});

describe('MarketingComments', () => {
  beforeEach(() => { lib.fetchAutoReply.mockResolvedValue({ enabled: false, rules: [] }); });

  const COMMENT = {
    id: 'c1', author: '@bia', text: 'Como baixo o app?', commented_at: '2026-10-30T10:00:00Z', hidden: false, answered: false,
    post_caption: 'Treino novo', post_permalink: 'https://ig/p', account: { platform: 'instagram', username: 'eafit' },
  };

  it('responde com resposta pronta e atualiza a lista', async () => {
    lib.fetchComments.mockResolvedValue([COMMENT]);
    lib.replyComment.mockResolvedValue({ ok: true });
    wrap(<MarketingComments />);
    expect(await screen.findByText('Como baixo o app?')).toBeTruthy();
    expect(lib.fetchComments).toHaveBeenCalledWith({ filter: 'open', platform: '' });
    fireEvent.click(screen.getByRole('button', { name: /^Valeu, bia!/ }));
    expect(screen.getByLabelText('Resposta para @bia').value).toBe('Valeu, bia! 💪 Comece agora: eafit.com.br/app');
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));
    await waitFor(() => expect(lib.replyComment).toHaveBeenCalledWith('c1', 'Valeu, bia! 💪 Comece agora: eafit.com.br/app'));
    expect(await screen.findByText('Resposta publicada para @bia.')).toBeTruthy();
  });

  it('liga a resposta automática e explica por que um comentário ficou para a pessoa', async () => {
    lib.fetchComments.mockResolvedValue([{ ...COMMENT, auto_state: 'review', auto_reason: 'assunto delicado' }]);
    lib.fetchAutoReply.mockResolvedValue({ enabled: false, rules: [{ id: 'r1', name: 'Preço', keywords: ['quanto custa'], replies: [], active: false }] });
    lib.setAutoReplyEnabled.mockResolvedValue();
    wrap(<MarketingComments />);
    expect(await screen.findByText('Precisa de você')).toBeTruthy();
    expect(screen.getByText('Não respondido sozinho: assunto delicado.')).toBeTruthy();
    fireEvent.click(await screen.findByLabelText('Responder sozinho o que é simples'));
    await waitFor(() => expect(lib.setAutoReplyEnabled).toHaveBeenCalledWith(true));
    // Regra sem texto não pode ser ligada.
    fireEvent.click(screen.getByLabelText('Regra ligada'));
    expect(screen.getByRole('button', { name: 'Salvar regra' }).disabled).toBe(true);
  });

  it('oculta comentário e sincroniza sob demanda', async () => {
    lib.fetchComments.mockResolvedValue([COMMENT]);
    lib.hideComment.mockResolvedValue({ ok: true });
    lib.syncComments.mockResolvedValue({ results: [{ account: 'a2', comments: 3 }] });
    wrap(<MarketingComments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(lib.hideComment).toHaveBeenCalledWith('c1', true));
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar agora' }));
    expect(await screen.findByText('Comentários atualizados.')).toBeTruthy();
  });
});

describe('Publicação automática', () => {
  it('mostra o que falta e pausa', async () => {
    wrap(<MarketingPublish />);
    expect(await screen.findByText(/faltam 1 no feed, 0 em Reels, 2 em stories, 0 de nutrição e 0 de bom dia, treino e criar conta/)).toBeTruthy();
    expect(screen.getByText('já publicados').previousSibling.textContent).toBe('4');
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    await waitFor(() => expect(lib.setAutopostEnabled).toHaveBeenCalledWith(false));
    expect(await screen.findByRole('button', { name: 'Ligar' })).toBeTruthy();
  });

  it('some quando a fila não existe (migration pendente)', async () => {
    lib.fetchAutopost.mockRejectedValue(new Error('relation does not exist'));
    wrap(<MarketingPublish />);
    await waitFor(() => expect(lib.fetchAutopost).toHaveBeenCalled());
    expect(screen.queryByText('Publicação automática')).toBeNull();
  });
});

describe('nextAutopostSlots', () => {
  const pending = [{ id: 'f', format: 'feed' }, { id: 's', format: 'story' }];

  it('antes das 11h30 de Brasília num dia de feed: feed e story saem hoje', () => {
    const slots = nextAutopostSlots(pending, new Date('2026-11-04T13:00:00Z')); // qua 10h BRT
    expect(slots.map(s => [s.format, s.today])).toEqual([['feed', true], ['story', true]]);
  });

  it('depois do feed das 11h30: só o story sai hoje, o feed fica para sexta', () => {
    const slots = nextAutopostSlots(pending, new Date('2026-11-04T15:00:00Z')); // qua 12h BRT
    expect(slots.map(s => [s.format, s.today])).toEqual([['story', true], ['feed', false]]);
  });

  it('a meia-noite de Brasília já é outro dia', () => {
    expect(brtDay('2026-11-05T02:59:00Z')).toBe('2026-11-04');
    expect(brtDay('2026-11-05T03:00:00Z')).toBe('2026-11-05');
  });

  it('sem item pendente de um formato, ele não aparece', () => {
    expect(nextAutopostSlots([{ id: 'f', format: 'feed' }], new Date('2026-11-05T13:00:00Z')).map(s => s.format)).toEqual(['feed']);
  });
});

describe('o que a agenda considera publicável (foco e módulo)', () => {
  const queue = [
    { id: 'suspense', format: 'story', slot: null, hide_when_module: 'corrida' },
    { id: 'lancamento', format: 'story', slot: null, requires_module: 'corrida' },
    { id: 'bomdia', format: 'story', slot: 'bomdia' },
    { id: 'rotina', format: 'story', slot: null },
    { id: 'feed-normal', format: 'feed' },
  ];
  const ids = list => list.map(i => i.id);

  it('com o foco no Run e o módulo desligado, só sai a campanha "Em breve"', () => {
    expect(ids(publishableNow(queue, { focus: 'corrida', modulesOn: [] }))).toEqual(['suspense']);
  });

  it('com o módulo ligado, a campanha de lançamento sai e o "Em breve" e a rotina do formato esperam', () => {
    expect(ids(publishableNow(queue, { focus: 'corrida', modulesOn: ['corrida'] }))).toEqual(['lancamento']);
    // sem foco, módulo ligado: itens de lançamento vão na frente no formato; o resto do story espera, o feed segue
    expect(ids(publishableNow(queue, { focus: null, modulesOn: ['corrida'] }))).toEqual(['lancamento', 'feed-normal']);
  });

  it('sem foco e com o módulo desligado, sai tudo menos o que depende do módulo', () => {
    expect(ids(publishableNow(queue, { focus: null, modulesOn: [] }))).toEqual(['suspense', 'bomdia', 'rotina', 'feed-normal']);
  });

  it('sem regras (banco antigo) não filtra nada', () => {
    expect(ids(publishableNow(queue))).toEqual(ids(queue));
    expect(ids(publishableNow(queue, null))).toEqual(ids(queue));
  });
});

describe('agenda da fila automática', () => {
  it('um item por saída em cada formato, na ordem da fila', () => {
    const pending = [
      { id: 'f1', format: 'feed' }, { id: 's1', format: 'story' }, { id: 'f2', format: 'feed' }, { id: 'f3', format: 'feed' },
    ];
    const sched = autopostSchedule(pending, new Date('2026-11-05T13:00:00Z')); // quinta: sem feed
    expect(sched.map(s => `${s.item.id}@${s.at.toISOString().slice(0, 13)}`)).toEqual([
      's1@2026-11-05T15', 'f1@2026-11-06T14', 'f2@2026-11-09T14', 'f3@2026-11-11T14', // feed só seg, qua e sex
    ]);
  });

  const SEASON = { enabled: true, periods: [
    { theme: 'novembro_azul', startsOn: '2026-11-03', endsOn: '2026-11-30' },
    { theme: 'natal', startsOn: '2026-12-01', endsOn: '2026-12-26' },
  ] };

  it('item de temporada só sai com o tema no ar no app e, nele, passa na frente', () => {
    const pending = [
      { id: 'f1', format: 'feed' }, { id: 'natal', format: 'feed', season: 'natal' },
      { id: 'azul', format: 'feed', season: 'novembro_azul' }, { id: 'f2', format: 'feed' },
    ];
    const sched = autopostSchedule(pending, new Date('2026-11-29T13:00:00Z'), SEASON);
    expect(sched.map(s => `${s.item.id}@${s.at.toISOString().slice(0, 10)}`)).toEqual([
      'azul@2026-11-30', 'natal@2026-12-02', 'f1@2026-12-04', 'f2@2026-12-07', // feed só seg, qua e sex
    ]);
  });

  it('sem a temporada programada no app, o item de temporada fica fora da agenda', () => {
    const pending = [{ id: 'f1', format: 'feed' }, { id: 'carnaval', format: 'feed', season: 'carnaval' }];
    expect(autopostSchedule(pending, new Date('2026-11-05T13:00:00Z'), SEASON).map(s => s.item.id)).toEqual(['f1']);
    expect(autopostSchedule(pending, new Date('2026-11-05T13:00:00Z')).map(s => s.item.id)).toEqual(['f1']);
  });

  it('acha o tema do dia e marca o item de temporada', () => {
    expect(seasonOnDay(SEASON, '2026-12-01')).toBe('natal');
    expect(seasonOnDay(SEASON, '2026-12-27')).toBeNull();
    expect(seasonOnDay({ ...SEASON, enabled: false }, '2026-12-01')).toBeNull();
    expect(seasonOnDay({ enabled: true, theme: 'natal', startsOn: '2026-12-01', endsOn: '2026-12-26' }, '2026-12-10')).toBe('natal');
    expect(laneLabel({ format: 'story', season: 'natal' })).toBe('Story · 🎄 Natal');
  });

  it('separa as hashtags da legenda', () => {
    expect(splitCaption('Texto aqui 📲\n\nLink na bio 👇\n\n#personaltrainer #treino')).toEqual({
      body: 'Texto aqui 📲\n\nLink na bio 👇', tags: ['#personaltrainer', '#treino'],
    });
  });
});

describe('cartão da publicação automática', () => {
  it('mostra a legenda, as hashtags e o dia de cada item da fila', async () => {
    // Relógio fixo (segunda, 10h em Brasília): o feed sai hoje e fica à vista. Com a hora real,
    // numa sexta à tarde o próximo feed só sai na segunda e cai em "ver mais", quebrando o build.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-09T13:00:00Z'));
    try {
      wrap(<MarketingPublish />);
      expect(await screen.findByText(/1 pulado\(s\) por repetição/)).toBeTruthy();
      expect(screen.getAllByText(/Primeira linha/).length).toBeGreaterThan(0);
      expect(screen.getByText('Hashtags: #treino #app')).toBeTruthy();
      expect(screen.queryAllByText('Hoje').length + screen.queryAllByText(/^Amanhã/).length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('sem o mesmo roteiro em dias seguidos', () => {
  it('o tema é a chave sem o formato', () => {
    expect(autopostTheme('treino-feed')).toBe('treino');
    expect(autopostTheme('personal-painel-story')).toBe('personal-painel');
    expect(autopostTheme('nutri-cafe-1')).toBe('nutri-cafe-1');
  });

  it('tema que saiu nos últimos 3 dias fica para depois, em qualquer formato', () => {
    const posted = [{ key: 'treino-feed', posted_at: '2026-11-04T15:00:00Z' }, { key: 'evolucao-feed', posted_at: '2026-11-04T21:00:00Z' }];
    const pending = [
      { id: 's1', key: 'treino-story', format: 'story' }, { id: 's2', key: 'evolucao-story', format: 'story' },
      { id: 's3', key: 'ao-vivo-story', format: 'story' },
      { id: 'r1', key: 'evolucao-reel', format: 'reel' }, { id: 'r2', key: 'ao-vivo-reel', format: 'reel' }, { id: 'r3', key: 'nutricao-reel', format: 'reel' },
    ];
    const sched = autopostSchedule(pending, new Date('2026-11-05T13:00:00Z'), null, posted); // qui 10h BRT
    const today = sched.filter(x => x.today).map(x => x.item.key);
    // story 12h30: treino e evolução saíram ontem → ao vivo; Reel 20h45 (quinta é dia de Reel):
    // evolução recente, ao vivo acabou de sair → nutrição.
    expect(today).toEqual(['ao-vivo-story', 'nutricao-reel']);
    // Sem outra opção, o tema recente sai mesmo assim (não trava a faixa).
    expect(sched.map(x => x.item.key)).toEqual(expect.arrayContaining(['treino-story', 'evolucao-story', 'evolucao-reel', 'ao-vivo-reel']));
  });

  it('item de temporada também espera o tema esfriar', () => {
    const SEASON = { enabled: true, periods: [{ theme: 'novembro_azul', startsOn: '2026-11-03', endsOn: '2026-11-30' }] };
    const pending = [
      { id: 'fa', key: 'azul-feed', format: 'feed', season: 'novembro_azul' }, { id: 'sa', key: 'azul-story', format: 'story', season: 'novembro_azul' },
      { id: 's1', key: 'carga-story', format: 'story' }, { id: 's2', key: 'corpo-story', format: 'story' },
      { id: 's3', key: 'liga-story', format: 'story' },
    ];
    const sched = autopostSchedule(pending, new Date('2026-11-04T13:00:00Z'), SEASON); // quarta: dia de feed
    expect(sched.map(x => `${x.item.id}@${brtDay(x.at)}`)).toEqual(['fa@2026-11-04', 's1@2026-11-04', 's2@2026-11-05', 's3@2026-11-06', 'sa@2026-11-07']);
  });
});

describe('Reels na agenda', () => {
  it('quinta: story 12h30 e Reel 20h45; o feed só volta na sexta', () => {
    const pending = [{ id: 'f', format: 'feed' }, { id: 'r', format: 'reel' }, { id: 's', format: 'story' }];
    const sched = autopostSchedule(pending, new Date('2026-11-05T13:00:00Z')); // quinta
    expect(sched.map(s => `${s.format}@${s.at.toISOString().slice(11, 16)}`)).toEqual(['story@15:30', 'reel@23:45', 'feed@14:30']);
  });

  it('no sábado: bom dia 8h e Reel 18h30; o feed fica para segunda', () => {
    const pending = [{ id: 'f', format: 'feed' }, { id: 'r', format: 'reel' }, { id: 'b', format: 'story', slot: 'bomdia' }];
    const sched = autopostSchedule(pending, new Date('2026-11-07T05:00:00Z')); // sábado 2h BRT
    expect(sched.map(s => `${s.item.id}@${s.at.toISOString().slice(0, 16)}`)).toEqual(['b@2026-11-07T11:00', 'r@2026-11-07T21:30', 'f@2026-11-09T14:30']);
    expect(laneWhen(AUTOPOST_LANES.find(l => l.key === 'reel'))).toBe('ter, qui e sáb (sáb às 18h30, demais às 20h45)');
    expect(laneWhen(AUTOPOST_LANES.find(l => l.key === 'story:treino'))).toBe('todo dia às 16h30');
  });
});

describe('Publicar em abas', () => {
  it('abre na agenda, troca para o novo post e para o histórico', async () => {
    wrap(<MarketingPublish />);
    expect(await screen.findByRole('tab', { name: 'Agenda', selected: true })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Fila' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publicar agora' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Novo post' }));
    expect(await screen.findByText('Onde e como publicar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publicar agora' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Histórico/ }));
    expect(await screen.findByText('Histórico de posts')).toBeTruthy();
  });

  it('o histórico filtra por situação e conta cada grupo', async () => {
    lib.fetchPosts.mockResolvedValue([
      { id: 'p1', caption: 'ok', media: [], format: 'feed', scheduled_at: null, created_at: '2026-11-01T10:00:00Z', targets: [{ id: 't1', account_id: 'a1', status: 'published' }] },
      { id: 'p2', caption: 'falhou', media: [], format: 'feed', scheduled_at: null, created_at: '2026-11-01T11:00:00Z', targets: [{ id: 't2', account_id: 'a1', status: 'failed', error: 'x' }] },
    ]);
    wrap(<MarketingPublish />, '/?aba=historico');
    expect(await screen.findByRole('button', { name: 'Todos (2)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Com problema (1)' }));
    expect(screen.getByText('falhou')).toBeTruthy();
    expect(screen.queryByText('ok')).toBeNull();
  });
});

describe('Resultados', () => {
  const METRICS = [
    { account_id: 'a2', external_id: 'm1', permalink: 'https://ig/1', caption: 'Reel de treino\nresto', kind: 'reel', thumb_url: null, posted_at: new Date().toISOString(), likes: 12, comments: 3, shares: 4, saves: 9, reach: 300, views: 800, insights_ok: true },
    { account_id: 'a2', external_id: 'm2', permalink: 'https://ig/2', caption: 'Foto simples', kind: 'image', thumb_url: null, posted_at: new Date().toISOString(), likes: 5, comments: 0, shares: null, saves: 1, reach: 90, views: null, insights_ok: true },
    { account_id: 'a1', external_id: 'f1', permalink: 'https://fb/1', caption: 'Post no Facebook', kind: 'image', thumb_url: null, posted_at: new Date().toISOString(), likes: 2, comments: 0, shares: 0, saves: null, reach: null, views: null, insights_ok: false },
  ];

  beforeEach(() => {
    lib.fetchMetrics.mockResolvedValue(METRICS);
    lib.refreshMetrics.mockResolvedValue({ results: [{ account: 'a2', posts: 2 }] });
    lib.fetchAds.mockResolvedValue({ accounts: [], ads: [] });
    lib.fetchAdsConversion.mockResolvedValue([]);
    lib.fetchContentConversion.mockResolvedValue([
      { source: 'facebook', content: 'ab12cd34', caption: 'Erros que travam o ganho de massa', visits: 30, signups: 4, activated: 2, mature: 3, retained: 1 },
    ]);
    lib.fetchConversion.mockResolvedValue([
      { source: 'instagram', medium: 'bio', visits: 100, signups: 8, confirmed: 6, activated: 3, mature: 6, retained: 2 },
      { source: 'instagram', medium: 'story', visits: 40, signups: 1, confirmed: 1, activated: 0, mature: 0, retained: 0 },
    ]);
  });

  it('mostra cadastros por tipo de link e o desempenho, do melhor para o pior', async () => {
    wrap(<MarketingResults />);
    expect(await screen.findByText('Link da bio')).toBeTruthy();
    expect(screen.getByText('8%')).toBeTruthy(); // 8 cadastros em 100 visitas
    expect(screen.getByText('2,5%')).toBeTruthy(); // 1 em 40
    expect(screen.getByText('2 de 6')).toBeTruthy(); // seguiram treinando entre os dias 8 e 30
    expect(screen.getByText('Erros que travam o ganho de massa')).toBeTruthy(); // cadastros por post
    expect(screen.getByText('1 de 3')).toBeTruthy();
    const posts = await screen.findAllByText(/ver post/);
    expect(posts.length).toBe(3);
    expect(screen.getAllByText('Reel de treino').length).toBeGreaterThan(0);
    expect(screen.getByText(/Melhor post do período/)).toBeTruthy();
  });

  it('posts promovidos: totais, anúncios e aviso quando a conta de anúncios falha', async () => {
    lib.fetchAds.mockResolvedValue({
      accounts: [{ id: '99', name: 'EAFIT', currency: 'BRL' }],
      ads: [
        { id: 'ad1', account: '99', name: 'Reel promovido', status: 'ACTIVE', thumb_url: null, permalink: 'https://ig/p', spend: 30, impressions: 5000, reach: 4000, clicks: 60, results: 0 },
        { id: 'ad2', account: '99', name: 'Foto promovida', status: 'PAUSED', thumb_url: null, permalink: null, spend: 10, impressions: 1000, reach: 900, clicks: 0, results: 0 },
      ],
    });
    wrap(<MarketingResults />);
    expect(await screen.findByText('Reel promovido')).toBeTruthy();
    expect(screen.getByText('No ar')).toBeTruthy();
    expect(screen.getByText('Pausado')).toBeTruthy();
    expect(screen.getAllByText(/R\$\s?40,00/).length).toBeGreaterThan(0); // gasto total
    expect(screen.getAllByText(/R\$\s?0,50/).length).toBeGreaterThan(0); // 30 / 60 cliques
  });

  it('posts promovidos: sem conta de anúncios orienta a reconectar; erro da conta aparece', async () => {
    wrap(<MarketingResults />);
    expect(await screen.findByText(/Reconecte o Facebook em Marketing → Contas/)).toBeTruthy();
    cleanup();
    lib.fetchAds.mockResolvedValue({ accounts: [{ id: '99', name: 'EAFIT', currency: 'BRL', error: 'Acesso vencido' }], ads: [] });
    wrap(<MarketingResults />);
    expect(await screen.findByText(/Acesso vencido/)).toBeTruthy();
  });

  it('sugere o próximo post para promover, sem os que já têm anúncio', async () => {
    const old = h => new Date(Date.now() - h * 3_600_000).toISOString();
    lib.fetchMetrics.mockResolvedValue([
      { account_id: 'a2', external_id: 'm1', permalink: 'https://ig/p/1/', caption: 'Já promovido', kind: 'reel', thumb_url: null, posted_at: old(72), likes: 40, comments: 5, shares: 3, saves: 8, reach: 900, views: 2000, insights_ok: true },
      { account_id: 'a2', external_id: 'm2', permalink: 'https://ig/p/2/', caption: 'Candidato forte', kind: 'carousel', thumb_url: null, posted_at: old(96), likes: 30, comments: 4, shares: 2, saves: 12, reach: 500, views: null, insights_ok: true },
      { account_id: 'a2', external_id: 'm3', permalink: 'https://ig/p/3/', caption: 'Fraco', kind: 'image', thumb_url: null, posted_at: old(100), likes: 1, comments: 0, shares: 0, saves: 0, reach: 800, views: null, insights_ok: true },
      { account_id: 'a2', external_id: 'm4', permalink: 'https://ig/p/4/', caption: 'Recém-postado', kind: 'image', thumb_url: null, posted_at: old(2), likes: 50, comments: 9, shares: 0, saves: 0, reach: 100, views: null, insights_ok: true },
    ]);
    lib.fetchAccounts.mockResolvedValue([{ id: 'a2', platform: 'instagram', name: 'EAFIT' }]);
    lib.fetchAds.mockResolvedValue({
      accounts: [{ id: '99', name: 'EAFIT', currency: 'BRL' }],
      ads: [{ id: 'ad1', account: '99', name: 'Anúncio', status: 'ACTIVE', thumb_url: null, permalink: 'https://ig/p/1', post_id: null, spend: 5, impressions: 100, reach: 90, clicks: 3, results: 0 }],
    });
    wrap(<MarketingResults />);
    expect(await screen.findByText('Próximos para promover')).toBeTruthy();
    const box = within(screen.getByLabelText('Posts com potencial de promoção'));
    expect(box.getByText('Candidato forte')).toBeTruthy();
    expect(box.queryByText('Já promovido')).toBeNull(); // tem anúncio (mesmo link, com barra no fim)
    expect(box.queryByText('Recém-postado')).toBeNull(); // menos de 24 h: métrica ainda não assentou
    expect(box.queryByText('Fraco')).toBeNull(); // quase sem engajamento
  });

  it('sugestões por formato: carrossel e story (no ar mostra até quando)', async () => {
    const old = h => new Date(Date.now() - h * 3_600_000).toISOString();
    lib.fetchMetrics.mockResolvedValue([
      { account_id: 'a2', external_id: 'c1', permalink: 'https://ig/p/c1/', caption: 'Carrossel campeão', kind: 'carousel', thumb_url: null, posted_at: old(100), likes: 20, comments: 3, shares: 4, saves: 15, reach: 600, views: null, insights_ok: true },
      { account_id: 'a2', external_id: 'c2', permalink: 'https://ig/p/c2/', caption: 'Carrossel morno', kind: 'carousel', thumb_url: null, posted_at: old(120), likes: 3, comments: 0, shares: 0, saves: 0, reach: 600, views: null, insights_ok: true },
      { account_id: 'a2', external_id: 's1', permalink: 'https://ig/s/1/', caption: '', kind: 'story', thumb_url: null, posted_at: old(5), likes: null, comments: 6, shares: 2, saves: null, reach: 300, views: 400, insights_ok: true },
      { account_id: 'a2', external_id: 's2', permalink: 'https://ig/s/2/', caption: '', kind: 'story', thumb_url: null, posted_at: old(60), likes: null, comments: 1, shares: 0, saves: null, reach: 280, views: 350, insights_ok: true },
    ]);
    lib.fetchAccounts.mockResolvedValue([{ id: 'a2', platform: 'instagram', name: 'EAFIT' }]);
    lib.fetchAds.mockResolvedValue({ accounts: [{ id: '99', name: 'EAFIT', currency: 'BRL' }], ads: [] });
    wrap(<MarketingResults />);
    const box = within(await screen.findByLabelText('Posts com potencial de promoção'));
    fireEvent.click(box.getByRole('button', { name: 'Carrosséis' }));
    expect(box.getByText('Carrossel campeão')).toBeTruthy();
    expect(box.queryByText(/respostas/)).toBeNull();
    fireEvent.click(box.getByRole('button', { name: 'Stories' }));
    expect(box.getByText(/no ar até/)).toBeTruthy(); // o de 5 h ainda dá para impulsionar
    expect(box.getAllByText(/respostas/).length).toBe(2);
    expect(box.getByText(/^6 respostas/)).toBeTruthy();
  });

  it('anúncios: custo por cadastro geral e por anúncio (utm_content = id ou nome)', async () => {
    lib.fetchAds.mockResolvedValue({
      accounts: [{ id: '99', name: 'EAFIT', currency: 'BRL' }],
      ads: [
        { id: 'ad1', account: '99', name: 'Reel promovido', status: 'ACTIVE', thumb_url: null, permalink: null, post_id: null, spend: 30, impressions: 5000, reach: 4000, clicks: 60, results: 0 },
        { id: 'ad2', account: '99', name: 'Foto promovida', status: 'ACTIVE', thumb_url: null, permalink: null, post_id: null, spend: 10, impressions: 1000, reach: 900, clicks: 20, results: 0 },
      ],
    });
    lib.fetchAdsConversion.mockResolvedValue([
      { source: 'instagram', content: 'ad1', visits: 50, signups: 5, activated: 2 },
      { source: 'instagram', content: '', visits: 10, signups: 3, activated: 0 },
    ]);
    wrap(<MarketingResults />);
    expect(await screen.findByText('Reel promovido')).toBeTruthy();
    const box = within(screen.getByLabelText('Posts promovidos'));
    expect(await box.findByText('cadastros pelos links de anúncio')).toBeTruthy();
    expect(box.getByText(/R\$\s?5,00/)).toBeTruthy(); // 40 de gasto / 8 cadastros
    expect(box.getByText(/R\$\s?6,00/)).toBeTruthy(); // anúncio 1: 30 / 5
  });

  it('resumo da semana e melhor horário aparecem; resumo tem texto para copiar', async () => {
    const at = (daysAgo, hour) => { const d = new Date(Date.now() - daysAgo * 86_400_000); d.setUTCHours(hour + 3, 0, 0, 0); return d.toISOString(); };
    const mk = (id, daysAgo, hour, likes) => ({ account_id: 'a2', external_id: id, permalink: `https://ig/${id}`, caption: `Post ${id} #treino #dieta`, kind: 'image', thumb_url: null, posted_at: at(daysAgo, hour), likes, comments: 0, shares: 0, saves: 0, reach: null, views: null, insights_ok: false });
    lib.fetchMetrics.mockResolvedValue([mk('a', 2, 20, 12), mk('b', 3, 20, 10), mk('c', 4, 11, 2), mk('d', 5, 11, 3), mk('e', 6, 7, 1), mk('f', 8, 7, 2)]);
    lib.fetchAccounts.mockResolvedValue([{ id: 'a2', platform: 'instagram', name: 'EAFIT' }]);
    wrap(<MarketingResults />);
    const week = within(await screen.findByLabelText('Resumo da semana'));
    expect(await week.findByText(/Resumo da semana · EAFIT/)).toBeTruthy();
    expect(week.getByRole('button', { name: 'Copiar resumo' })).toBeTruthy();
    const timing = within(screen.getByLabelText('Melhor horário e hashtags'));
    expect(timing.getAllByText(/Noite/).length).toBeGreaterThan(0); // os de 20h engajam mais
    expect(timing.getAllByText(/#treino/).length).toBeGreaterThan(0);
  });

  it('sem alcance mostra o motivo que a Meta informou', async () => {
    lib.fetchMetrics.mockResolvedValue([{ ...METRICS[2] }]);
    lib.fetchAccounts.mockResolvedValue([{ id: 'a1', platform: 'facebook', name: 'EAFIT', metrics_note: '(#10) Application does not have permission (código 10)' }]);
    wrap(<MarketingResults />);
    expect(await screen.findByText(/Application does not have permission/)).toBeTruthy();
  });

  it('filtra por rede e atualiza as métricas na hora', async () => {
    wrap(<MarketingResults />);
    await screen.findAllByText('Reel de treino');
    fireEvent.click(screen.getByRole('button', { name: 'Facebook' }));
    expect(within(screen.getByLabelText('Desempenho dos posts')).queryByText('Reel de treino')).toBeNull();
    expect(screen.getAllByText('Post no Facebook').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar métricas' }));
    await waitFor(() => expect(lib.refreshMetrics).toHaveBeenCalled());
    expect(await screen.findByText('Métricas atualizadas.')).toBeTruthy();
  });

  it('sem insights, avisa que falta a permissão', async () => {
    lib.fetchMetrics.mockResolvedValue([{ ...METRICS[2] }]);
    wrap(<MarketingResults />);
    expect(await screen.findByText(/permissão de insights/)).toBeTruthy();
  });
});

describe('lib: resultados', () => {
  it('pontua pelo alcance, depois visualizações, depois interações', () => {
    expect(postScore({ reach: 300, views: 800, likes: 1 })).toBe(300);
    expect(postScore({ reach: null, views: 800, likes: 1 })).toBe(800);
    expect(postScore({ reach: null, views: null, likes: 5, comments: 2, shares: 1, saves: 2 })).toBe(10);
  });

  it('média por formato, do que mais rende para o que menos', () => {
    const avg = averageByKind([
      { kind: 'reel', reach: 300 }, { kind: 'reel', reach: 100 }, { kind: 'image', reach: 90 },
    ]);
    expect(avg.map(g => [g.kind, g.average, g.posts])).toEqual([['reel', 200, 2], ['image', 90, 1]]);
  });

  it('cadastros por visita', () => {
    expect(conversionRate(100, 8)).toBe(8);
    expect(conversionRate(0, 3)).toBeNull();
    expect(conversionRate(40, 1)).toBe(2.5);
  });
});

describe('Fila: editor', () => {
  const QUEUE = [
    { id: 'q1', format: 'feed', position: 1, caption: 'Primeiro post\n\n#treino', media: [{ type: 'image', url: 'https://x/1.jpg' }] },
    { id: 'q2', format: 'feed', position: 2, caption: 'Segundo post', media: [{ type: 'image', url: 'https://x/2.jpg' }] },
    { id: 'q3', format: 'story', position: 3, caption: '', media: [{ type: 'image', url: 'https://x/3.jpg' }] },
  ];
  const skipped = { id: 'q9', format: 'feed', position: 9, caption: 'Repetido', media: [{ type: 'image', url: 'https://x/9.jpg' }], skipped_at: '2026-11-04T10:00:00Z' };

  beforeEach(() => {
    lib.fetchAutopost.mockResolvedValue({ enabled: true, items: QUEUE, pending: QUEUE, skipped: [skipped], posted: 0 });
    for (const fn of ['updateQueueCaption', 'moveQueueItem', 'removeQueueItem', 'restoreQueueItem', 'addQueueItem']) lib[fn].mockResolvedValue(undefined);
  });

  it('lista a fila por formato e desliga subir no primeiro e descer no último', async () => {
    wrap(<MarketingPublish />, '/?aba=fila');
    expect(await screen.findByText(/Feed · seg, qua e sex às 11h30 \(2 na fila\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Subir item 1 de feed' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Descer item 2 de feed' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Descer item 1 de feed' }).disabled).toBe(false);
  });

  it('reordena, edita a legenda e remove só depois de confirmar', async () => {
    wrap(<MarketingPublish />, '/?aba=fila');
    fireEvent.click(await screen.findByRole('button', { name: 'Descer item 1 de feed' }));
    await waitFor(() => expect(lib.moveQueueItem).toHaveBeenCalledWith('q1', 'down'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar legenda' })[0]);
    fireEvent.change(screen.getByLabelText('Legenda'), { target: { value: 'Legenda nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(lib.updateQueueCaption).toHaveBeenCalledWith('q1', 'Legenda nova'));
    expect(await screen.findByText('Legenda salva.')).toBeTruthy();

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover' })[0]);
    expect(lib.removeQueueItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover' })[0]);
    await waitFor(() => expect(lib.removeQueueItem).toHaveBeenCalledWith('q1')); // a faixa do feed (11h30) vem antes da do story (17h30)
  });

  it('repõe um item pulado por repetição', async () => {
    wrap(<MarketingPublish />, '/?aba=fila');
    fireEvent.click(await screen.findByRole('button', { name: 'Repor na fila' }));
    await waitFor(() => expect(lib.restoreQueueItem).toHaveBeenCalledWith('q9'));
  });

  it('adiciona um item novo com a mídia da biblioteca', async () => {
    wrap(<MarketingPublish />, '/?aba=fila');
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar à fila' }));
    fireEvent.change(screen.getByLabelText('Legenda'), { target: { value: 'Post novo #treino' } });
    fireEvent.click(screen.getByRole('button', { name: /Arte treino/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar ao fim da fila' }));
    await waitFor(() => expect(lib.addQueueItem).toHaveBeenCalledWith({
      format: 'feed', slot: '', caption: 'Post novo #treino', media: [{ type: 'image', url: 'https://cdn/arte.jpg', title: 'Arte treino' }],
    }));
    expect(await screen.findByText('Item adicionado ao fim da fila.')).toBeTruthy();
  });

  it('numera a posição dentro do formato', () => {
    expect(queuePosition(QUEUE, QUEUE[1])).toEqual({ first: false, last: true, number: 2, total: 2 });
    expect(queuePosition(QUEUE, QUEUE[2])).toEqual({ first: true, last: true, number: 1, total: 1 });
  });
});

describe('Gerador de Reel', () => {
  beforeEach(() => {
    reelVideo.canRenderReels.mockReturnValue(true);
    reelVideo.renderReel.mockImplementation(async ({ onProgress }) => {
      onProgress(0.5);
      return { blob: new Blob(['mp4'], { type: 'video/mp4' }), width: 1080, height: 1920, seconds: 12 };
    });
    lib.uploadMedia.mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn(() => 'blob:reel');
    URL.revokeObjectURL = vi.fn();
  });

  it('gera o Reel com o texto sugerido, mostra a prévia e salva na biblioteca como MP4', async () => {
    wrap(<MarketingMedia />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Criar Reel' }))[0]);
    expect(screen.getByLabelText('Gancho (abre o vídeo)').value).toBe('Ainda monta treino em planilha?');
    fireEvent.change(screen.getByLabelText('Título (junto do print)'), { target: { value: 'Treino em segundos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Reel' }));
    await waitFor(() => expect(reelVideo.renderReel).toHaveBeenCalledWith(expect.objectContaining({
      imageUrl: 'https://eafit.com.br/img/app/treino.webp', hook: 'Ainda monta treino em planilha?', title: 'Treino em segundos',
    })));
    expect(await screen.findByLabelText('Prévia do Reel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar na biblioteca' }));
    await waitFor(() => expect(lib.uploadMedia).toHaveBeenCalled());
    const arg = lib.uploadMedia.mock.calls[0][0];
    expect([arg.file.type, arg.title, arg.width, arg.height, arg.adminId]).toEqual(['video/mp4', 'Reel · Treino em segundos', 1080, 1920, 'admin-1']);
    const link = await screen.findByRole('link', { name: /adicione à fila/ });
    expect(link.getAttribute('href')).toBe('/marketing?aba=fila');
  });

  it('limpa de uma vez as mídias que nenhum post da fila usa, com uma confirmação só', async () => {
    lib.fetchMedia.mockResolvedValue([
      { id: 'm1', kind: 'video', storage_path: '111-em-uso.mp4', title: 'Em uso', size_bytes: 3e6, url: 'u1' },
      { id: 'm2', kind: 'image', storage_path: '222-velha.jpg', title: 'Velha', size_bytes: 2e5, url: 'u2' },
    ]);
    lib.fetchMediaInUse.mockResolvedValue(['https://x.supabase.co/storage/v1/object/public/marketing-media/111-em-uso.mp4']);
    lib.removeMediaBatch.mockResolvedValue({ done: 1, failed: [] });
    wrap(<MarketingMedia />);
    fireEvent.click(await screen.findByRole('button', { name: 'Limpar mídias sem uso' }));
    const box = await screen.findByRole('region', { name: 'Limpeza da biblioteca' });
    expect(within(box).getByText(/Velha/)).toBeTruthy();
    expect(within(box).queryByText(/Em uso/)).toBeNull();
    fireEvent.click(within(box).getByRole('button', { name: 'Remover 1 definitivamente' }));
    await waitFor(() => expect(lib.removeMediaBatch).toHaveBeenCalledWith([expect.objectContaining({ id: 'm2' })]));
    expect(await screen.findByText(/1 mídia sem uso removida/)).toBeTruthy();
  });

  it('avisa quando o navegador não gera vídeo e trava o botão', async () => {
    reelVideo.canRenderReels.mockReturnValue(false);
    wrap(<MarketingMedia />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Criar Reel' }))[0]);
    expect(screen.getByText(/Este navegador não gera vídeo/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar Reel' }).disabled).toBe(true);
  });

  it('mostra o erro do codificador sem travar a tela', async () => {
    reelVideo.renderReel.mockRejectedValue(new Error('Este navegador não codifica áudio AAC'));
    wrap(<MarketingMedia />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Criar Reel' }))[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Reel' }));
    expect(await screen.findByText(/Erro: Este navegador não codifica áudio AAC/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar Reel' }).disabled).toBe(false);
  });
});

describe('Gerador de story em vídeo', () => {
  beforeEach(() => {
    reelVideo.canRenderReels.mockReturnValue(true);
    reelVideo.renderStory.mockImplementation(async ({ onProgress }) => {
      onProgress(0.5);
      return { blob: new Blob(['mp4'], { type: 'video/mp4' }), width: 1080, height: 1920, seconds: 8 };
    });
    lib.uploadMedia.mockResolvedValue(undefined);
    URL.createObjectURL = vi.fn(() => 'blob:story');
    URL.revokeObjectURL = vi.fn();
  });

  it('gera o story com etiqueta, título e música escolhidos e salva na biblioteca como MP4', async () => {
    wrap(<MarketingMedia />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Criar story' }))[0]);
    expect(screen.getByLabelText('Título').value).toBe('Treino pronto em segundos');
    fireEvent.change(screen.getByLabelText(/Etiqueta/), { target: { value: 'DICA' } });
    fireEvent.change(screen.getByLabelText('Visual'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Música'), { target: { value: 'calm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar story' }));
    await waitFor(() => expect(reelVideo.renderStory).toHaveBeenCalledWith(expect.objectContaining({
      imageUrl: 'https://eafit.com.br/img/app/treino.webp', pill: 'DICA', title: 'Treino pronto em segundos', style: 'calm', variant: 2,
    })));
    expect(await screen.findByLabelText('Prévia do story')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar na biblioteca' }));
    await waitFor(() => expect(lib.uploadMedia).toHaveBeenCalled());
    const arg = lib.uploadMedia.mock.calls[0][0];
    expect([arg.file.type, arg.title, arg.width, arg.height]).toEqual(['video/mp4', 'Story · Treino pronto em segundos', 1080, 1920]);
  });

  it('trava o botão quando o navegador não gera vídeo', async () => {
    reelVideo.canRenderReels.mockReturnValue(false);
    wrap(<MarketingMedia />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Criar story' }))[0]);
    expect(screen.getByRole('button', { name: 'Gerar story' }).disabled).toBe(true);
  });
});

describe('quadros e trilha do Reel', () => {
  it('trilha: 12 s em estéreo, pico em 0,7 e sempre igual', () => {
    const a = synthTrack(DURATION);
    const b = synthTrack(DURATION);
    expect(a.left.length).toBe(DURATION * a.sampleRate);
    const peak = a.left.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(0.7);
    expect(a.left[1000]).toBe(b.left[1000]);
    expect(a.left[a.left.length - 1]).toBeCloseTo(0, 3); // termina em silêncio
  });

  it('desenha as 3 cenas sem erro em qualquer instante', () => {
    const calls = [];
    const ctx = new Proxy({}, {
      get: (_, name) => (name === 'measureText' ? () => ({ width: 100 }) : name === 'createLinearGradient' || name === 'createRadialGradient'
        ? () => ({ addColorStop() {} }) : (...args) => calls.push([name, args])),
      set: () => true,
    });
    const img = { width: 100, height: 200 };
    for (const t of [0, 1, 3.5, 6, 9.7, 11.9]) drawReelFrame(ctx, { hook: 'Gancho', title: 'Título', sub: 'Sub' }, img, t);
    expect(calls.some(([n]) => n === 'drawImage')).toBe(true); // o print aparece na cena 2
    expect(FPS * DURATION).toBe(288);
  });
});

describe('story em vídeo: quadros e trilha eletrônica', () => {
  it('trilha eletrônica: 8 s em estéreo, pico em 0,7, sempre igual e cada transposição soa diferente', () => {
    const opts = { style: 'electric', sweeps: [STORY_DROP] };
    const a = synthTrack(STORY_DURATION, opts);
    const b = synthTrack(STORY_DURATION, opts);
    const c = synthTrack(STORY_DURATION, { ...opts, shift: 3 });
    expect(a.left.length).toBe(STORY_DURATION * a.sampleRate);
    expect(a.left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeGreaterThan(0.6);
    expect(a.left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThanOrEqual(0.7);
    expect(a.left[44100]).toBe(b.left[44100]);
    expect(a.left.some((v, i) => v !== c.left[i])).toBe(true);
    expect(a.left[a.left.length - 1]).toBeCloseTo(0, 3);
  });

  it('desenha todas as variantes sem erro, com o print entrando e o flash do drop', () => {
    const img = { width: 100, height: 200 };
    for (let variant = 0; variant < STORY_VARIANTS.length; variant += 1) {
      const calls = [];
      const ctx = new Proxy({}, {
        get: (_, name) => (name === 'measureText' ? () => ({ width: 100 }) : name === 'createLinearGradient' || name === 'createRadialGradient'
          ? () => ({ addColorStop() {} }) : (...args) => calls.push([name, args])),
        set: () => true,
      });
      for (const t of [0, 0.5, 1.5, STORY_DROP, 2.2, 5, 7.9]) drawStoryFrame(ctx, { pill: 'DICA', title: 'Treino pronto em segundos', sub: 'Sub', variant }, img, t);
      expect(calls.some(([n]) => n === 'drawImage')).toBe(true);
      // chamada para o app em todo story
      expect(calls.some(([n, args]) => n === 'fillText' && /LINK NA BIO/.test(args[0]))).toBe(true);
    }
  });
});

describe('editar e excluir o que já foi publicado', () => {
  const POST = {
    id: 'p8', caption: 'Legenda antiga', format: 'feed', media: [{ type: 'image', url: 'https://x/1.jpg' }], scheduled_at: null, created_at: '2026-10-30T10:00:00Z',
    targets: [
      { id: 't1', account_id: 'a1', status: 'published', permalink: 'https://fb/p' },
      { id: 't2', account_id: 'a2', status: 'published', permalink: 'https://ig/p' },
    ],
  };

  beforeEach(() => { lib.fetchPosts.mockResolvedValue([POST]); });

  it('edita a legenda no Facebook e avisa que o Instagram não deixa', async () => {
    lib.editPost.mockResolvedValue({ changed: false, results: [{ target: 't1', ok: true }, { target: 't2', ok: false, error: 'O Instagram não permite editar a legenda pela API.' }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar legenda' }));
    fireEvent.change(screen.getByLabelText('Nova legenda'), { target: { value: 'Legenda nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nas redes que permitem' }));
    await waitFor(() => expect(lib.editPost).toHaveBeenCalledWith('p8', 'Legenda nova'));
    expect(await screen.findByText(/Mudou em Facebook\. Não mudou: Instagram: O Instagram não permite editar/)).toBeTruthy();
  });

  it('legenda mudou em todas as redes: fecha o editor', async () => {
    lib.editPost.mockResolvedValue({ changed: true, results: [{ target: 't1', ok: true }, { target: 't2', ok: true }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar legenda' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nas redes que permitem' }));
    expect(await screen.findByText('Legenda atualizada em Facebook, Instagram.')).toBeTruthy();
    expect(screen.queryByLabelText('Nova legenda')).toBeNull();
  });

  it('excluir e republicar: apaga nas redes, cria o post de novo com a legenda nova e publica', async () => {
    lib.deletePost.mockResolvedValue({ removed: true, results: [{ ok: true }, { ok: true }] });
    lib.createPost.mockResolvedValue('p9');
    lib.runPost.mockResolvedValue({ results: [{ id: 'n1', status: 'published' }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar legenda' }));
    fireEvent.change(screen.getByLabelText('Nova legenda'), { target: { value: 'Legenda nova' } });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir e republicar' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Curtidas, comentários e visualizações'));
    await waitFor(() => expect(lib.createPost).toHaveBeenCalledWith({
      caption: 'Legenda nova', media: POST.media, accountIds: ['a1', 'a2'], format: 'feed',
    }));
    expect(lib.deletePost).toHaveBeenCalledWith('p8');
    expect(lib.runPost).toHaveBeenCalledWith('p9');
    expect(await screen.findByText('Excluído e republicado com a legenda nova.')).toBeTruthy();
  });

  it('não republica se alguma rede não conseguiu excluir', async () => {
    lib.deletePost.mockResolvedValue({ removed: false, results: [{ ok: true }, { ok: false, error: 'sem permissão' }] });
    wrap(<MarketingPublish />, '/?aba=historico');
    fireEvent.click(await screen.findByRole('button', { name: 'Editar legenda' }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir e republicar' }));
    expect(await screen.findByText(/Nada foi republicado/)).toBeTruthy();
    expect(lib.createPost).not.toHaveBeenCalled();
  });

  it('Resultados: edita só posts do Facebook e exclui posts feitos direto na rede', async () => {
    lib.fetchMetrics.mockResolvedValue([
      { account_id: 'a2', external_id: 'm1', permalink: 'https://ig/1', caption: 'Post do Instagram', kind: 'image', thumb_url: null, posted_at: new Date().toISOString(), likes: 1, comments: 0, shares: null, saves: null, reach: null, views: null, insights_ok: false },
      { account_id: 'a1', external_id: 'f1', permalink: 'https://fb/1', caption: 'Post do Facebook', kind: 'image', thumb_url: null, posted_at: new Date().toISOString(), likes: 2, comments: 0, shares: 0, saves: null, reach: null, views: null, insights_ok: false },
    ]);
    lib.fetchConversion.mockResolvedValue([]);
    lib.deleteExternalPost.mockResolvedValue({ removed: true });
    lib.editExternalPost.mockResolvedValue({ changed: true });
    wrap(<MarketingResults />);
    const edits = await screen.findAllByRole('button', { name: 'Editar legenda' });
    expect(edits.length).toBe(1); // só o do Facebook

    fireEvent.click(edits[0]);
    fireEvent.change(screen.getByLabelText('Nova legenda'), { target: { value: 'Texto novo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(lib.editExternalPost).toHaveBeenCalledWith('a1', 'f1', 'Texto novo'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' })[0]);
    await waitFor(() => expect(lib.deleteExternalPost).toHaveBeenCalled());
    expect(await screen.findByText('Post excluído.')).toBeTruthy();
  });
});

describe('Agenda: editar e excluir o que já saiu', () => {
  const sent = { id: 'q1', format: 'feed', position: 1, caption: 'Legenda publicada', media: [{ type: 'image', url: 'https://x/1.jpg' }], post_id: 'p20', posted_at: new Date().toISOString() };
  const POST = {
    id: 'p20', caption: 'Legenda publicada', format: 'feed', media: sent.media, scheduled_at: null, created_at: new Date().toISOString(),
    targets: [{ id: 't1', account_id: 'a1', status: 'published', permalink: 'https://fb/p' }],
  };

  beforeEach(() => {
    lib.fetchAutopost.mockResolvedValue({ enabled: true, items: [sent], pending: [], skipped: [], posted: 1 });
    lib.fetchPosts.mockResolvedValue([POST]);
  });

  it('o item já publicado traz Editar legenda e Excluir direto na Agenda', async () => {
    lib.deletePost.mockResolvedValue({ removed: true, results: [{ ok: true }] });
    wrap(<MarketingPublish />);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('apagado em 1 rede(s)'));
    await waitFor(() => expect(lib.deletePost).toHaveBeenCalledWith('p20'));
    expect(await screen.findByText('Post excluído.')).toBeTruthy();
  });

  it('edita a legenda sem sair da Agenda', async () => {
    lib.editPost.mockResolvedValue({ changed: true, results: [{ target: 't1', ok: true }] });
    wrap(<MarketingPublish />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar legenda' }));
    fireEvent.change(screen.getByLabelText('Nova legenda'), { target: { value: 'Texto novo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nas redes que permitem' }));
    await waitFor(() => expect(lib.editPost).toHaveBeenCalledWith('p20', 'Texto novo'));
    expect(await screen.findByText('Legenda atualizada em Facebook.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Agenda', selected: true })).toBeTruthy();
  });

  it('item cujo post já foi excluído só mostra o aviso', async () => {
    lib.fetchAutopost.mockResolvedValue({ enabled: true, items: [{ ...sent, post_id: null }], pending: [], skipped: [], posted: 1 });
    wrap(<MarketingPublish />);
    expect(await screen.findByText('Post excluído.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull();
  });
});

describe('stories de nutrição por refeição', () => {
  it('café e água estão desligados; o story geral sai uma vez por dia, às 12h30', () => {
    const pending = [
      { id: 'c', format: 'story', slot: 'cafe' }, { id: 'w', format: 'story', slot: 'agua' },
      { id: 'g1', format: 'story' }, { id: 'g2', format: 'story' }, { id: 'g3', format: 'story' }, { id: 'g4', format: 'story' },
    ];
    const sched = autopostSchedule(pending, new Date('2026-11-05T05:00:00Z')); // 2h BRT
    expect(sched.map(x => `${x.item.id}@${x.at.toISOString().slice(0, 16)}`)).toEqual([
      'g1@2026-11-05T15:30', 'g2@2026-11-06T15:30', 'g3@2026-11-07T15:30', 'g4@2026-11-08T15:30',
    ]);
  });

  it('bom dia (7h30), criar conta (10h) e hora do treino (16h30) têm faixa própria; bom dia vai para 8h no fim de semana', () => {
    const pending = [
      { id: 'b', format: 'story', slot: 'bomdia' }, { id: 'c', format: 'story', slot: 'conta' }, { id: 't', format: 'story', slot: 'treino' },
    ];
    const fmt = sched => sched.map(x => `${x.item.id}@${x.at.toISOString().slice(0, 16)}`);
    expect(fmt(autopostSchedule(pending, new Date('2026-11-05T05:00:00Z')))).toEqual([ // quinta 2h BRT
      'b@2026-11-05T10:30', 'c@2026-11-05T13:00', 't@2026-11-05T19:30',
    ]);
    expect(fmt(autopostSchedule([pending[0]], new Date('2026-11-07T05:00:00Z')))).toEqual(['b@2026-11-07T11:00']); // sábado
    expect(laneKey(pending[0])).toBe('story:bomdia');
  });

  it('o story de nutrição não atrapalha a faixa do story geral', () => {
    expect(laneKey({ format: 'story', slot: 'cafe' })).toBe('story:cafe');
    expect(laneKey({ format: 'story', slot: null })).toBe('story');
    expect(laneKey({ format: 'reel' })).toBe('reel');
    const sched = autopostSchedule([{ id: 'g', format: 'story' }, { id: 'c', format: 'story', slot: 'cafe' }], new Date('2026-11-05T05:00:00Z'));
    expect(sched.map(x => x.lane).sort()).toEqual(['story']); // faixa de café desligada
  });

  it('na Fila, o story de nutrição é adicionado com o horário escolhido', async () => {
    lib.fetchAutopost.mockResolvedValue({ enabled: true, items: [], pending: [], skipped: [], posted: 0 });
    lib.addQueueItem.mockResolvedValue(undefined);
    wrap(<MarketingPublish />, '/?aba=fila');
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar à fila' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Story' }));
    fireEvent.change(screen.getByLabelText('Horário do story'), { target: { value: 'agua' } });
    fireEvent.click(screen.getByRole('button', { name: /Arte treino/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar ao fim da fila' }));
    await waitFor(() => expect(lib.addQueueItem).toHaveBeenCalledWith({
      format: 'story', slot: 'agua', caption: '', media: [{ type: 'image', url: 'https://cdn/arte.jpg', title: 'Arte treino' }],
    }));
  });

  it('a Fila mostra uma seção para café, hidratação e o story geral', async () => {
    lib.fetchAutopost.mockResolvedValue({
      enabled: true, items: [], skipped: [], posted: 0,
      pending: [{ id: 's1', format: 'story', slot: null, position: 1, caption: '', media: [{ type: 'video', url: 'https://x/s.mp4' }] }],
    });
    wrap(<MarketingPublish />, '/?aba=fila');
    expect(await screen.findByText(/Story · todo dia às 12h30 \(1 na fila\)/)).toBeTruthy();
    expect(screen.getByText(/Story · Café da manhã \(desligado\) · desligado \(0 na fila\)/)).toBeTruthy();
  });
});

describe('lib: análises de marketing', () => {
  const now = new Date('2026-11-12T15:00:00Z').getTime();
  const at = (daysAgo, hourSp) => new Date(Date.UTC(2026, 10, 12 - daysAgo, hourSp + 3, 0, 0)).toISOString();
  const post = (id, daysAgo, hourSp, likes, extra = {}) => ({ account_id: 'a', external_id: id, permalink: `https://ig/${id}/`, caption: '', kind: 'image', posted_at: at(daysAgo, hourSp), likes, comments: 0, shares: 0, saves: 0, reach: null, ...extra });

  it('melhor horário: dia e período com maior engajamento vs a média, só com 2+ posts', () => {
    const t = bestTimes([post('1', 2, 20, 10), post('2', 9, 20, 12), post('3', 3, 8, 1), post('4', 10, 8, 1), post('5', 4, 12, 4)], { now });
    expect(t.bestPeriod.key).toBe('noite');
    expect(t.byPeriod.find(p => p.key === 'manha').ratio).toBeLessThan(1);
    expect(t.byPeriod.find(p => p.key === 'almoco').posts).toBe(1); // 1 post não vira "melhor"
  });

  it('hashtags: média do engajamento dos posts que usaram, só hashtag em 2+ posts', () => {
    const tags = hashtagStats([
      post('1', 2, 20, 10, { caption: 'a #Treino #dieta' }), post('2', 5, 20, 12, { caption: 'b #treino' }),
      post('3', 6, 20, 1, { caption: 'c #dieta #raro' }), post('4', 7, 20, 1, { caption: 'd #dieta' }),
    ], { now });
    expect(tags.best[0].tag).toBe('#treino'); // sem diferenciar maiúscula
    expect(tags.best[0].posts).toBe(2);
    expect(tags.best.some(t => t.tag === '#raro')).toBe(false);
  });

  it('em alta: post de menos de 72 h bem acima da média e sem anúncio', () => {
    const list = [post('old1', 20, 10, 2), post('old2', 25, 10, 2), post('old3', 18, 10, 2), { ...post('hot', 0, 9, 30), posted_at: new Date(now - 10 * 3_600_000).toISOString() }];
    expect(trendingPosts(list, [], { now }).map(m => m.external_id)).toEqual(['hot']);
    expect(trendingPosts(list, [{ post_id: 'hot', permalink: null }], { now })).toEqual([]);
  });

  it('em alta/sugestões: anúncio de Reel (/p/CODIGO) exclui o post (/reel/CODIGO)', () => {
    const list = [{ ...post('a', 3, 10, 12), permalink: 'https://www.instagram.com/reel/AbC123/' }, post('b', 4, 10, 2), post('c', 5, 10, 2)];
    const sug = promoCandidates(list, [{ post_id: null, permalink: 'https://www.instagram.com/p/AbC123/' }], { now });
    expect(sug.map(m => m.external_id)).not.toContain('a');
  });

  it('adSignups liga o cadastro ao anúncio por id ou nome e soma o total', () => {
    const ads = [{ id: 'ad1', name: 'Reel A' }, { id: 'ad2', name: 'Foto B' }, { id: 'ad3', name: 'Sem link' }];
    const r = adSignups(ads, [
      { content: 'AD1', visits: 10, signups: 2, activated: 1 }, { content: 'foto b', visits: 5, signups: 3, activated: 0 }, { content: '', visits: 1, signups: 1, activated: 0 },
    ]);
    expect(r.perAd.get('ad1').signups).toBe(2);
    expect(r.perAd.get('ad2').signups).toBe(3);
    expect(r.perAd.get('ad3')).toBeNull();
    expect(r.totals.signups).toBe(6);
  });

  it('resumo semanal soma só a última semana', () => {
    const s = weeklySummary({
      metrics: [post('1', 2, 10, 5), post('2', 3, 10, 7), post('3', 12, 10, 100), post('s', 1, 10, 0, { kind: 'story', comments: 2 })],
      ads: [{ spend: 20, reach: 500, clicks: 10, impressions: 800, results: 0 }], conversion: [{ visits: 30, signups: 4 }], now,
    });
    expect([s.posts, s.stories, s.interactions, s.spend, s.signups]).toEqual([2, 1, 12, 20, 4]);
  });
});

describe('Agenda: posts agendados à mão', () => {
  it('um agendamento fora dos 30 posts mais recentes continua aparecendo na agenda', async () => {
    const future = new Date(Date.now() + 2 * 86_400_000);
    future.setHours(9, 0, 0, 0);
    const old = {
      id: 'velho', caption: '', media: [{ type: 'image', url: 'https://x/1.jpg' }], format: 'story', scheduled_at: future.toISOString(),
      created_at: '2026-11-01T10:00:00Z', targets: [{ id: 't9', account_id: 'a2', status: 'pending' }],
    };
    lib.fetchPosts.mockResolvedValue([]); // o corte dos mais recentes não trouxe o post
    lib.fetchScheduledPosts.mockResolvedValue([old]);
    // Sem fila automática: ela ocuparia os dias à vista da agenda (conforme a hora do dia) e o post à mão cairia em "ver mais".
    lib.fetchAutopost.mockResolvedValue({ enabled: false, items: [], pending: [], skipped: [], posted: 0 });
    wrap(<MarketingPublish />);
    expect(await screen.findByText('agendado à mão')).toBeTruthy();
  });

  it('se a busca dos agendados falhar, a tela abre normal com o histórico', async () => {
    lib.fetchPosts.mockResolvedValue([{ id: 'p1', caption: 'ok', media: [], format: 'feed', scheduled_at: null, created_at: '2026-11-01T10:00:00Z', targets: [] }]);
    lib.fetchScheduledPosts.mockRejectedValue(new Error('boom'));
    wrap(<MarketingPublish />, '/?aba=historico');
    expect(await screen.findByText('ok')).toBeTruthy();
  });
});
