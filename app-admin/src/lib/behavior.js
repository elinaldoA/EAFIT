import { db } from './supabase';

// Leitura e formatação das métricas de comportamento (Análises →
// Comportamento). RPCs em supabase/migrations/20261027010000_behavior_tracking.sql;
// quem grava é app-react/src/lib/tracking.js e o <script> da landing.

async function rpcRows(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data || [];
}

export const fetchVisitBreakdown = (days = 30) => rpcRows('admin_visit_breakdown', { days_back: days });
export const fetchAuthEvents = (days = 30) => rpcRows('admin_auth_events', { days_back: days });
export const fetchUserEvents = (days = 30) => rpcRows('admin_user_events', { days_back: days });
export const fetchClientBreakdown = (days = 30) => rpcRows('admin_client_breakdown', { days_back: days });
export const fetchSitePages = (days = 30) => rpcRows('admin_site_pages', { days_back: days });
export const fetchSiteEngagement = (days = 30) => rpcRows('admin_site_engagement', { days_back: days });
export const fetchUtmBreakdown = (days = 30) => rpcRows('admin_utm_breakdown', { days_back: days });
export const fetchEmailStats = (days = 30) => rpcRows('admin_email_stats', { days_back: days });
export const fetchSessionStats = (days = 30) => rpcRows('admin_session_stats', { days_back: days });
export const fetchAccessTimeline = (bucket = 'dia', buckets = 30) => rpcRows('admin_access_timeline', { p_bucket: bucket, p_buckets: buckets });
export const fetchInstallRetention = () => rpcRows('admin_install_retention');
export const fetchWorkoutDropoff = (days = 30, maxRows = 10) => rpcRows('admin_workout_dropoff', { days_back: days, max_rows: maxRows });

export const fetchVisitorStages = (days = 30) => rpcRows('admin_visitor_stages', { days_back: days });
export const fetchLostVisitors = (days = 30, maxRows = 50) => rpcRows('admin_lost_visitors', { days_back: days, max_rows: maxRows });

export async function fetchWorkoutCompletion(days = 30) {
  return (await rpcRows('admin_workout_completion', { days_back: days }))[0] || null;
}

export async function fetchUserClient(userId) {
  return (await rpcRows('admin_user_client', { target: userId }))[0] || null;
}

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export const OS_LABELS = { android: 'Android', ios: 'iOS (iPhone/iPad)', windows: 'Windows', mac: 'Mac', linux: 'Linux', outro: 'Outro', desconhecido: 'Não registrado' };
export const BROWSER_LABELS = { chrome: 'Chrome', safari: 'Safari', firefox: 'Firefox', edge: 'Edge', samsung: 'Samsung Internet', opera: 'Opera', outro: 'Outro', desconhecido: 'Não registrado' };
export const DEVICE_LABELS = { celular: 'Celular', tablet: 'Tablet', desktop: 'Desktop', desconhecido: 'Não registrado' };
export const LANG_LABELS = { pt: 'Português', en: 'Inglês', outro: 'Outro', desconhecido: 'Não registrado' };
export const MODE_LABELS = { standalone: 'App instalado', browser: 'Pelo navegador' };
export const PUSH_LABELS = { granted: 'Permitiu', denied: 'Bloqueou', default: 'Ainda não respondeu', unsupported: 'Aparelho sem suporte' };

// Linhas (dimension, value, <countKey>) de uma dimensão → barras ordenadas
// pelo total, com rótulo legível e % do total da dimensão.
export function groupDimension(rows, dimension, labels = {}, countKey = 'visits') {
  const items = (rows || [])
    .filter(r => r.dimension === dimension)
    .map(r => ({ value: r.value, label: labels[r.value] || r.value || '—', total: Number(r[countKey]) || 0 }));
  const sum = items.reduce((t, i) => t + i.total, 0);
  return items
    .map(i => ({ ...i, pct: pct(i.total, sum) }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

// 24 colunas (00h–23h, Brasília), com zero onde não houve visita.
export function hourSeries(rows) {
  const byHour = new Map((rows || []).filter(r => r.dimension === 'hour').map(r => [Number(r.value), Number(r.visits) || 0]));
  return Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${String(h).padStart(2, '0')}h`, total: byHour.get(h) || 0 }));
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function weekdaySeries(rows) {
  const byDay = new Map((rows || []).filter(r => r.dimension === 'weekday').map(r => [Number(r.value), Number(r.visits) || 0]));
  return WEEKDAYS.map((label, d) => ({ day: d, label, total: byDay.get(d) || 0 }));
}

// Maior valor de uma série, pra destacar o pico ("melhor horário").
export function peakOf(series) {
  const top = (series || []).reduce((best, s) => (s.total > (best?.total ?? 0) ? s : best), null);
  return top && top.total > 0 ? top : null;
}

// Linha do tempo de acessos (20261201010000_access_timeline.sql). Cada opção
// olha um número fixo de intervalos pra trás; "dia" segue o período da tela.
export const TIMELINE_BUCKETS = [
  { key: 'dia', label: 'Por dia' },
  { key: 'hora', label: 'Por hora' },
  { key: 'minuto', label: 'Por minuto' },
];
export const TIMELINE_SPAN = {
  hora: { buckets: 48, note: 'Últimas 48 horas.' },
  minuto: { buckets: 120, note: 'Últimos 120 minutos.' },
};

export function timelineBuckets(bucket, days) {
  if (bucket === 'dia') return days > 0 ? Math.min(days, 90) : 90;
  return TIMELINE_SPAN[bucket].buckets;
}

// "2026-10-26T14:05:00" (já em Brasília, sem fuso) → partes, sem passar por
// Date pra não deslocar o horário pelo fuso do navegador.
function bucketParts(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(value || ''));
  return m ? { y: m[1], mo: m[2], d: m[3], h: m[4], mi: m[5] } : null;
}

export function bucketLabel(value, bucket) {
  const p = bucketParts(value);
  if (!p) return '—';
  if (bucket === 'minuto') return `${p.h}:${p.mi}`;
  if (bucket === 'hora') return `${p.h}h`;
  return `${p.d}/${p.mo}`;
}

export function bucketFullLabel(value, bucket) {
  const p = bucketParts(value);
  if (!p) return '—';
  const date = `${p.d}/${p.mo}/${p.y}`;
  if (bucket === 'minuto') return `${date} ${p.h}:${p.mi}`;
  if (bucket === 'hora') return `${date} ${p.h}h`;
  return date;
}

// Linhas (bucket_at, site_visits, app_accesses, app_users) → série pro gráfico,
// totais e o intervalo mais movimentado (site + app).
export function buildAccessTimeline(rows, bucket = 'dia') {
  const series = (rows || []).map(r => {
    const site = Number(r.site_visits) || 0;
    const app = Number(r.app_accesses) || 0;
    return {
      key: r.bucket_at, label: bucketLabel(r.bucket_at, bucket), full: bucketFullLabel(r.bucket_at, bucket),
      site, app, users: Number(r.app_users) || 0, total: site + app,
    };
  });
  return {
    series,
    site: series.reduce((t, s) => t + s.site, 0),
    app: series.reduce((t, s) => t + s.app, 0),
    peak: peakOf(series),
    // Só intervalos com acesso, do mais recente pro mais antigo.
    active: series.filter(s => s.total > 0).reverse(),
  };
}

const SIGNUP_STEPS = [
  { key: 'signup_start', label: 'Começaram a preencher' },
  { key: 'signup_submit', label: 'Tentaram enviar' },
  { key: 'signup_ok', label: 'Criaram a conta' },
];

// Motivo gravado pelo app (lib/tracking.js) ou o code do Supabase Auth.
const AUTH_ERROR_LABELS = {
  termos: 'Não aceitou os Termos de Uso',
  sem_email: 'Enviou sem e-mail',
  sem_senha: 'Enviou sem senha',
  senha_curta: 'Senha curta demais',
  weak_password: 'Senha fraca (recusada pelo servidor)',
  user_already_exists: 'E-mail já tem conta',
  email_exists: 'E-mail já tem conta',
  email_address_invalid: 'E-mail inválido',
  validation_failed: 'E-mail ou senha em formato inválido',
  over_email_send_rate_limit: 'Limite de e-mails atingido',
  over_request_rate_limit: 'Muitas tentativas seguidas',
  signup_disabled: 'Cadastros desativados',
  invalid_credentials: 'E-mail ou senha errados',
  email_not_confirmed: 'E-mail ainda não confirmado',
  user_banned: 'Conta suspensa',
  conta_admin: 'Conta de administrador',
  outro: 'Outro erro (rede, servidor)',
  login: 'Na tela Entrar',
  signup: 'Na tela Criar conta',
  navegador_interno: 'Navegador do Instagram, TikTok etc. (bloqueado)',
  access_denied: 'Cancelou no Google',
  inicio: 'Não abriu o Google',
  retorno_app: 'Falhou na volta ao app Android',
  fechamento: 'Entrou, mas não gravou o cadastro (termos e origem)',
};

export function authErrorLabel(detail) {
  return AUTH_ERROR_LABELS[detail] || detail || 'Outro erro';
}

// Linhas (event, detail, total) → etapas do cadastro (% da 1ª etapa e da
// anterior), erros de cadastro e erros de login, do mais comum pro mais raro.
export function buildSignup(rows) {
  const total = event => (rows || []).filter(r => r.event === event).reduce((t, r) => t + (Number(r.total) || 0), 0);
  const counts = SIGNUP_STEPS.map(s => total(s.key));
  const steps = SIGNUP_STEPS.map((s, i) => ({
    ...s, count: counts[i], pctOfStart: pct(counts[i], counts[0]), pctOfPrev: i === 0 ? null : pct(counts[i], counts[i - 1]),
  }));
  const errorsOf = event => (rows || [])
    .filter(r => r.event === event)
    .map(r => ({ detail: r.detail, label: authErrorLabel(r.detail), total: Number(r.total) || 0 }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  return {
    steps, signupErrors: errorsOf('signup_error'), loginErrors: errorsOf('login_error'),
    googleClicks: errorsOf('google_click'), googleErrors: errorsOf('google_error'),
  };
}

// Jornada por navegador (20261130010000_visitor_journey.sql): etapa mais
// avançada, da mais rasa pra mais funda. As duas últimas são conversão.
export const VISITOR_STAGES = [
  { key: 'so_landing', label: 'Só viram a landing' },
  { key: 'clicou_cta', label: 'Clicaram para ir ao app' },
  { key: 'tela_acesso', label: 'Chegaram à tela de acesso' },
  { key: 'comecou_cadastro', label: 'Começaram o cadastro' },
  { key: 'enviou', label: 'Enviaram o cadastro' },
  { key: 'erro_cadastro', label: 'Deu erro no cadastro' },
  { key: 'cadastrou', label: 'Criaram a conta', converted: true },
  { key: 'ja_tinha_conta', label: 'Já tinham conta (entraram)', converted: true },
];
const STAGE_LABELS = Object.fromEntries(VISITOR_STAGES.map(s => [s.key, s.label]));
export const stageLabel = key => STAGE_LABELS[key] || key || '—';

const DAYS_BUCKETS = [
  { value: '1', label: '1 dia' },
  { value: '2', label: '2 dias' },
  { value: '3-5', label: '3 a 5 dias' },
  { value: '6+', label: '6 dias ou mais' },
];

// Linhas (dimension, value, visitors) → resumo de quem não converteu.
// `stages` traz todas as etapas (com zero) e quantos voltaram em 2+ dias.
export function buildVisitorJourney(rows) {
  const list = rows || [];
  const count = (dimension, value) => Number(list.find(r => r.dimension === dimension && r.value === value)?.visitors) || 0;
  const total = VISITOR_STAGES.reduce((t, s) => t + count('stage', s.key), 0);
  const lost = VISITOR_STAGES.filter(s => !s.converted).reduce((t, s) => t + count('stage', s.key), 0);
  const converted = total - lost;
  const lostReturning = VISITOR_STAGES.filter(s => !s.converted).reduce((t, s) => t + count('stage_return', s.key), 0);
  const stages = VISITOR_STAGES.map(s => {
    const n = count('stage', s.key);
    return { ...s, value: s.key, total: n, returning: count('stage_return', s.key), pct: pct(n, total) };
  });
  const dimRows = (dimension, labels = {}) => groupDimension(list, dimension, labels, 'visitors');
  const days = DAYS_BUCKETS.map(b => ({ ...b, total: count('lost_days', b.value) }))
    .map(b => ({ ...b, pct: pct(b.total, lost) }));
  return {
    total, lost, converted, lostReturning,
    lostPct: pct(lost, total), lostReturningPct: pct(lostReturning, lost),
    stages, days,
    sources: dimRows('lost_source'),
    devices: dimRows('lost_device', DEVICE_LABELS),
  };
}

const ONBOARDING_STEPS = [
  { key: 'view', label: 'Abriram o formulário' },
  { key: 'nome', label: 'Informaram o nome' },
  { key: 'sexo', label: 'Informaram o sexo' },
  { key: 'idade', label: 'Informaram a idade' },
  { key: 'peso', label: 'Informaram o peso' },
  { key: 'altura', label: 'Informaram a altura' },
  { key: 'submit', label: 'Clicaram em "Gerar meu treino"' },
  { key: 'done', label: 'Plano gerado' },
];
const ONBOARDING_ERRORS = {
  erro_nome: 'Nome não informado',
  erro_sexo: 'Sexo não informado',
  // Antes do erro por campo (nov/2026), um só evento valia para sexo ou idade.
  erro_idade: 'Idade inválida (ou sexo, nos dados antigos)',
  erro_peso: 'Peso inválido',
  erro_altura: 'Altura inválida',
  erro_plano: 'Falha ao gerar o plano',
};

export const PAGE_LABELS = { treino: 'Treino', historico: 'Histórico', hidratacao: 'Hidratação', nutricao: 'Nutrição', dash: 'Evolução', perfil: 'Perfil', personal: 'Modo Personal' };
export const FEATURE_LABELS = {
  live_mode: 'Modo treino ao vivo',
  voice_coach: 'Treinador por voz',
  rest_timer: 'Timer de descanso',
  exercise_demo: 'Demonstração de exercício',
  plan_editor: 'Editor de treino',
  water: 'Registro de água',
  protein: 'Registro de proteína',
  checkin: 'Check-in diário',
  measurements: 'Medidas corporais',
  photos: 'Fotos de progresso',
  discomfort: 'Registro de desconforto',
  challenges: 'Desafios',
  friends: 'Amigos e feed',
  share_card: 'Compartilhar card de treino',
  invite: 'Convidar amigo',
  export: 'Exportar dados',
  feedback: 'Enviar feedback',
  superset: 'Bi-set e circuito',
  warmup: 'Séries de aquecimento',
  bio_lock: 'Bloqueio por biometria',
  quick_workout: 'Treino no tempo disponível',
  live_open: 'Funil: abriu o modo treino',
  live_first_set: 'Funil: marcou a primeira série',
  live_exit_with_sets: 'Funil: saiu do modo treino (com séries)',
  live_exit_no_sets: 'Funil: saiu do modo treino (sem nenhuma série)',
  first_workout_start: 'Botão "Começar pelo primeiro treino"',
  first_steps_workout: 'Primeiros passos: fazer o primeiro treino',
  mobility: 'Mobilidade guiada',
  plate_calc: 'Calculadora de anilhas',
  strength_goals: 'Metas de carga',
  food_search: 'Busca de alimentos',
  barcode: 'Código de barras (alimentos)',
};

// Linhas (event, detail, users, days) → o que a página de Comportamento
// mostra sobre usuários logados. `pct` é sempre sobre os usuários com
// qualquer evento no período (linha '__active__').
export function buildUserEvents(rows) {
  const list = rows || [];
  const active = Number(list.find(r => r.event === '__active__')?.users) || 0;
  const of = (event, labels) => list
    .filter(r => r.event === event)
    .map(r => ({ key: r.detail, label: labels[r.detail] || r.detail, users: Number(r.users) || 0, days: Number(r.days) || 0 }))
    .map(i => ({ ...i, pct: pct(i.users, active) }))
    .sort((a, b) => b.users - a.users || a.label.localeCompare(b.label));

  const usersOf = (event, detail) => Number(list.find(r => r.event === event && r.detail === detail)?.users) || 0;
  const onbCounts = ONBOARDING_STEPS.map(s => usersOf('onboarding', s.key));
  const onboarding = ONBOARDING_STEPS.map((s, i) => ({ ...s, count: onbCounts[i], pctOfStart: pct(onbCounts[i], onbCounts[0]) }));
  const onboardingErrors = Object.entries(ONBOARDING_ERRORS)
    .map(([key, label]) => ({ key, label, users: usersOf('onboarding', key) }))
    .filter(e => e.users > 0)
    .sort((a, b) => b.users - a.users);

  // Features conhecidas que ninguém usou também aparecem (com zero): saber o
  // que não é usado é metade do valor desta tela.
  const used = of('feature', FEATURE_LABELS);
  const unused = Object.entries(FEATURE_LABELS)
    .filter(([key]) => !used.some(u => u.key === key))
    .map(([key, label]) => ({ key, label, users: 0, days: 0, pct: active > 0 ? 0 : null }));

  return {
    active,
    pages: of('page', PAGE_LABELS),
    features: [...used, ...unused],
    onboarding,
    onboardingErrors,
    pushOpens: { users: usersOf('push', 'open'), pct: pct(usersOf('push', 'open'), active) },
  };
}

// App instalado × navegador: usuários em cada modo e % que treinou em 7 dias.
export function buildInstallRetention(rows) {
  return ['standalone', 'browser'].map(mode => {
    const row = (rows || []).find(r => r.display_mode === mode);
    const users = Number(row?.users) || 0;
    const trained = Number(row?.trained_7d) || 0;
    return { mode, label: MODE_LABELS[mode], users, trained, pct: pct(trained, users) };
  });
}

export function buildCompletion(row) {
  const started = Number(row?.started) || 0;
  const completed = Number(row?.completed) || 0;
  return {
    started,
    completed,
    abandoned: Math.max(0, started - completed),
    pct: pct(completed, started),
    avg: formatDuration(row?.avg_duration_seconds),
    median: formatDuration(row?.median_duration_seconds),
  };
}

export function formatDuration(seconds) {
  const s = Number(seconds);
  if (!s || s <= 0) return '—';
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

// Retrato do último acesso de um usuário → pares rótulo/valor pra ficha.
// "Campinas · SP · Brasil" a partir da localização do último IP.
export function describePlace(c) {
  if (!c?.country) return c?.ip ? 'Aguardando localização' : '—';
  let country = c.country;
  try { country = new Intl.DisplayNames(['pt-BR'], { type: 'region' }).of(c.country) || c.country; } catch { /* sem Intl */ }
  return [c.city, c.uf || c.region, country].filter(Boolean).join(' · ');
}

export function describeClient(c) {
  if (!c) return [];
  return [
    ['Sistema', OS_LABELS[c.os] || c.os],
    ['Navegador', BROWSER_LABELS[c.browser] || c.browser],
    ['Aparelho', DEVICE_LABELS[c.device] || c.device],
    ['Modo', MODE_LABELS[c.display_mode] || c.display_mode],
    ['Versão do app', c.app_version || '—'],
    ['Idioma', LANG_LABELS[c.lang] || c.lang],
    ['Notificações', PUSH_LABELS[c.push_permission] || c.push_permission],
    ['Último acesso', c.last_seen ? c.last_seen.split('-').reverse().join('/') : '—'],
    ['IP', c.ip || '—'],
    ['Local', describePlace(c)],
  ];
}

export const EMAIL_KIND_LABELS = {
  'boas-vindas': 'Boas-vindas',
  resumo: 'Resumo semanal',
  volta: 'Convite para voltar',
  pesquisa: 'Por que pararam (pesquisa)',
  aviso: 'Comunicado do admin',
  resposta: 'Resposta a feedback',
  relatorio: 'Relatório do admin',
  alerta: 'Alertas do admin',
  exclusao: 'Conta excluída',
  descadastro: 'Descadastros',
};

// Uma linha por tipo de e-mail (enviados, falhas, pulados) mais o total de
// descadastros e quantos saíram hoje (o Gmail corta em ~500 por dia).
export function buildEmailStats(rows, bigRows) {
  const byKind = new Map();
  let sentToday = 0;
  let unsubscribed = 0;
  for (const r of rows || []) {
    const total = Number(r.total) || 0;
    if (r.status === 'unsubscribed') { unsubscribed += total; continue; }
    const row = byKind.get(r.kind) || { kind: r.kind, label: EMAIL_KIND_LABELS[r.kind] || r.kind, sent: 0, error: 0, skipped: 0 };
    row[r.status] = (row[r.status] || 0) + total;
    byKind.set(r.kind, row);
    if (r.status === 'sent') sentToday += Number(r.today) || 0;
  }
  const kinds = [...byKind.values()].sort((a, b) => b.sent - a.sent || a.label.localeCompare(b.label));
  const sent = kinds.reduce((t, k) => t + k.sent, 0);
  const error = kinds.reduce((t, k) => t + k.error, 0);
  const prevSent = bigRows ? Math.max(sentIn(bigRows) - sent, 0) : null;
  return { kinds, sent, prevSent, error, sentToday, unsubscribed, errorPct: sent + error ? Math.round((error / (sent + error)) * 100) : null };
}

const DURATION_BANDS = ['<10s', '10-60s', '1-5min', '5-15min', '15min+'];
const PER_USER_BANDS = ['1', '2-3', '4-7', '8+'];

export function formatSeconds(secs) {
  const s = Math.max(0, Math.round(Number(secs) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m}min ${s % 60}s` : `${m}min`;
}

// Resumo das sessões do app: contas, sessões por conta, mediana de duração,
// telas por sessão, quem usa 2+ aparelhos e as faixas de duração / de
// sessões por conta (todas as faixas, mesmo com zero).
export function buildSessionStats(rows, bigRows) {
  const list = rows || [];
  const num = (dimension, value = '') => Number(list.find(r => r.dimension === dimension && r.value === value)?.n) || 0;
  const sessions = num('total', 'sessions');
  const users = num('total', 'users');
  const bands = (dimension, order) => {
    const items = order.map(value => ({ value, label: value, total: num(dimension, value) }));
    const sum = items.reduce((t, i) => t + i.total, 0);
    return items.map(i => ({ ...i, pct: pct(i.total, sum) }));
  };
  const prevSessions = bigRows ? Math.max((Number(bigRows.find(r => r.dimension === 'total' && r.value === 'sessions')?.n) || 0) - sessions, 0) : null;
  return {
    sessions, prevSessions, users,
    perUser: users ? Math.round((sessions / users) * 10) / 10 : null,
    medianSeconds: sessions ? num('median_s') : null,
    avgScreens: sessions ? num('avg_screens') / 10 : null,
    multiDeviceUsers: num('total', 'multi_device_users'),
    multiDevicePct: pct(num('total', 'multi_device_users'), users),
    durations: bands('duration', DURATION_BANDS),
    perUserBands: bands('per_user', PER_USER_BANDS),
  };
}

// Páginas do site com o engajamento ao lado (tempo mediano, rolagem média e
// saídas rápidas). `engagement` pode vir vazio (migration ainda não aplicada
// ou nenhuma saída medida): a página aparece só com os acessos.
export function buildSitePages(pages, engagement, bigPages) {
  const byPath = new Map((engagement || []).map(e => [e.path, e]));
  const prev = previousCounts(bigPages, pages, r => r.path, r => r.views);
  return (pages || []).map(p => {
    const e = byPath.get(p.path);
    const measured = Number(e?.measured) || 0;
    return {
      path: p.path,
      views: Number(p.views) || 0,
      visitors: Number(p.visitors) || 0,
      prevViews: prev ? prev.get(p.path) || 0 : null,
      medianSeconds: measured ? Number(e.median_seconds) || 0 : null,
      avgScroll: measured ? Number(e.avg_scroll) || 0 : null,
      quickPct: measured ? pct(Number(e.quick_exits) || 0, measured) : null,
    };
  });
}

// Contagem do período anterior sem nova consulta: o painel busca o dobro do
// período (`big`) e tira o período atual. Só serve para números que somam
// (acessos, envios, sessões), não para mediana nem para contas distintas.
// null quando não há o período dobrado (ex.: “Todos”).
export function previousCounts(bigRows, curRows, keyOf, valOf) {
  if (!bigRows) return null;
  const cur = new Map();
  for (const r of curRows || []) cur.set(keyOf(r), (cur.get(keyOf(r)) || 0) + (Number(valOf(r)) || 0));
  const prev = new Map();
  for (const r of bigRows) {
    const k = keyOf(r);
    prev.set(k, (prev.get(k) || 0) + (Number(valOf(r)) || 0));
  }
  for (const [k, v] of prev) prev.set(k, Math.max(v - (cur.get(k) || 0), 0));
  return prev;
}

function sentIn(rows) {
  return rows.filter(r => r.status === 'sent').reduce((t, r) => t + (Number(r.total) || 0), 0);
}
