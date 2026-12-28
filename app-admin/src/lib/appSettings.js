import { db } from './supabase';

// Recursos que o app de fato lê (isFlagOn em app-react). Chave sem valor =
// ligado. Só entra aqui o que existe no app: uma chave sem leitor no código
// não faria nada.
export const KNOWN_FLAGS = [
  { key: 'fotos_progresso', label: 'Fotos de progresso', hint: 'Card no Dashboard do app.' },
  { key: 'convite_amigos', label: 'Convidar amigos', hint: 'Atalho no Perfil do app.' },
  { key: 'feedback', label: 'Enviar feedback', hint: 'Formulário de sugestão/problema/elogio no Perfil do app.' },
  { key: 'avaliar_app', label: 'Pedir avaliação do app', hint: 'Modal "Está gostando do EAFIT?" ao fechar o resumo do treino. A nota cai na fila de Feedback.' },
  { key: 'desafios', label: 'Desafios', hint: 'Card de desafios em Dashboard → Treinos.' },
  { key: 'amigos', label: 'Amigos e feed', hint: 'Aba Amigos do Dashboard (lista de amigos, ranking semanal e feed).' },
  { key: 'checkin_diario', label: 'Check-in diário', hint: 'Pergunta de energia, sono e humor na tela de Treino e o resumo em Dashboard → Corpo.' },
  { key: 'sono_recuperacao', label: 'Sono e recuperação', hint: 'Registro de horas dormidas, média e sono em falta da semana e dica de recuperação em Dashboard → Corpo.' },
  { key: 'respiracao', label: 'Respiração e relaxamento', hint: 'Sessões de respiração guiada (4-7-8, quadrada, equilibrada e pós-treino) em Dashboard → Corpo, com resumo da semana.' },
  { key: 'jejum', label: 'Jejum intermitente', hint: 'Cronômetro de jejum na aba Nutrição, com meta em horas, histórico, resumo de 30 dias e aviso quando a meta chega.' },
  { key: 'suplementos', label: 'Suplementos e medicamentos', hint: 'Card na aba Nutrição para cadastrar o que a pessoa toma, marcar as doses do dia e receber lembrete no horário.' },
  { key: 'medidas_corporais', label: 'Medidas corporais', hint: 'Registro de cintura, quadril, peito, braço e coxa em Dashboard → Corpo.' },
  { key: 'treino_rapido', label: 'Treino no tempo disponível', hint: '"Pouco tempo hoje?" no card do treino de hoje: enxuga o treino do dia para 20, 30 ou 45 min.' },
  { key: 'mobilidade', label: 'Mobilidade e alongamento', hint: 'Rotina guiada antes e depois do treino (no dia do treino) e alongamento no dia de descanso.' },
  { key: 'anilhas', label: 'Calculadora de anilhas', hint: 'Botão "Anilhas" nos exercícios com barra ou leg press: quais anilhas pôr em cada lado.' },
  { key: 'volume_musculo', label: 'Volume por músculo', hint: 'Card de séries da semana por grupo muscular em Dashboard → Treinos.' },
  { key: 'trocar_hoje', label: 'Trocar exercício só hoje', hint: 'No "Trocar exercício", a opção "Só hoje": o plano não muda e amanhã o exercício original volta.' },
  { key: 'metas_carga', label: 'Metas de carga', hint: 'Metas com prazo e projeção em Dashboard → Recordes, e a meta no exercício durante o treino.' },
];

// Módulos de esporte ainda não lançados para todos (released: false em
// app-react/src/modules/registry.js). Liberado aqui = qualquer pessoa pode
// escolher o esporte no cadastro e no Perfil do app.
export const SPORT_MODULES = [
  { key: 'corrida', name: 'EAFIT Run', label: '🏃 EAFIT Run (corrida)', hint: 'Abas Início (feed de corridas dos amigos com aplausos), Gravar (corrida ao vivo com GPS e voz, programa 5K/10K/meia opcional), Desafios (do mês e km da semana entre amigos) e Você (totais e recordes). Sem aba de musculação. Liberar mostra "Seu esporte" no cadastro e "Meu esporte" no Perfil.' },
  { key: 'caminhada', name: 'EAFIT Walk', opensAt: '2027-01-01T10:00:00-03:00', label: '🚶 EAFIT Walk (caminhada)', hint: 'Abas Início (passos de hoje, trilha da semana e sequência), Desafios (do mês e passos da semana entre amigos), Caminhar (caminhada ao vivo com GPS e passos, rotas e planejador), Você (evolução e histórico). Sem aba de musculação. Liberar mostra "Seu esporte" no cadastro e "Meu esporte" no Perfil.' },
  { key: 'ciclismo', name: 'EAFIT Bike', opensAt: '2027-02-01T10:00:00-03:00', label: '🚴 EAFIT Bike (ciclismo)', hint: 'Abas Início (semana, meta e ranking entre amigos), Desafios (do mês e da comunidade), Pedalar (pedal ao vivo com GPS, velocidade e subida) e Você (totais, recordes e histórico). Sem aba de musculação. Liberar mostra "Seu esporte" no cadastro e "Meu esporte" no Perfil.' },
];

// Aviso da abertura automática ainda por vir ('' se não há data ou já passou).
// opensAt repete o agendamento do job pg_cron "liberar-modulo-<key>": mudou a
// data no banco, mude aqui.
export function scheduledOpening(module, now = Date.now()) {
  const at = Date.parse(module?.opensAt || '');
  if (!(at > now)) return '';
  const fmt = options => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...options }).format(at);
  return `Abre automaticamente em ${fmt({ day: '2-digit', month: '2-digit', year: 'numeric' })}, às ${fmt({ hour: 'numeric', hourCycle: 'h23' }).replace(/\D/g, '')}h (Brasília).`;
}

export const BANNER_LEVELS = [
  { value: 'info', label: 'Informação' },
  { value: 'success', label: 'Novidade' },
  { value: 'warning', label: 'Atenção' },
];

export const DEFAULT_SETTINGS = {
  maintenance: { enabled: false, message: '' },
  banner: { enabled: false, message: '', level: 'info', linkUrl: '', linkLabel: '', startsOn: '', endsOn: '', version: 0 },
  flags: {},
  moved: { enabled: false, url: '' },
  season: { enabled: false, periods: [] },
  minVersion: { version: '', mode: 'warn', message: '' },
  modules: { enabled: [] },
};

// Temas de temporada que o app e o site sabem desenhar (SEASONS em
// app-react/src/lib/season.js e em public/landing/assets/site.js), na ordem
// do calendário.
export const SEASON_THEMES = [
  { value: 'carnaval', label: '🎭 Carnaval' },
  { value: 'pascoa', label: '🐰 Páscoa' },
  { value: 'namorados', label: '💕 Dia dos Namorados' },
  { value: 'festa_junina', label: '🌽 Festa Junina' },
  { value: 'outubro_rosa', label: '💗 Outubro Rosa' },
  { value: 'halloween', label: '🎃 Dia das Bruxas' },
  { value: 'novembro_azul', label: '💙 Novembro Azul' },
  { value: 'natal', label: '🎄 Natal' },
  { value: 'ano_novo', label: '🎆 Ano Novo' },
];

export const seasonThemeLabel = theme => SEASON_THEMES.find(s => s.value === theme)?.label || theme;

const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// Mesmo formato aceito pelo app (lib/appConfig.js): 1, 1.4 ou 1.4.2.
export const isVersion = v => typeof v === 'string' && /^\d+(\.\d+){0,2}$/.test(v);

// "1.4.10" × "1.4.2" (igual a compareVersions em app-react/src/lib/appVersion.js).
export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(n => Number(n) || 0);
  const pb = String(b || '').split('.').map(n => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// Situação do aviso hoje, pelo período (datas YYYY-MM-DD no fuso do app;
// vazio = sem limite). 'agendado' | 'no_ar' | 'encerrado'.
export function bannerWindow(banner, today) {
  if (banner.startsOn && today < banner.startsOn) return 'agendado';
  if (banner.endsOn && today > banner.endsOn) return 'encerrado';
  return 'no_ar';
}

// Mesma leitura de normalizeConfig em app-react/src/lib/appConfig.js (os dois
// apps não compartilham build, então é duplicada). Aqui o banner mantém o
// texto mesmo desligado, pra o admin editar sem perder o rascunho.
export function normalizeSettings(rows) {
  const map = Object.fromEntries((rows || []).map(r => [r.key, r.value && typeof r.value === 'object' ? r.value : {}]));
  const m = map.maintenance || {};
  const b = map.banner || {};
  const mv = map.moved || {};
  const flags = {};
  for (const [k, v] of Object.entries(map.flags || {})) {
    if (typeof v === 'boolean') flags[k] = v;
  }
  return {
    maintenance: { enabled: m.enabled === true, message: String(m.message || '') },
    banner: {
      enabled: b.enabled === true,
      message: String(b.message || ''),
      level: BANNER_LEVELS.some(l => l.value === b.level) ? b.level : 'info',
      linkUrl: String(b.linkUrl || ''),
      linkLabel: String(b.linkLabel || ''),
      startsOn: isDay(b.startsOn) ? b.startsOn : '',
      endsOn: isDay(b.endsOn) ? b.endsOn : '',
      version: Number.isFinite(Number(b.version)) ? Number(b.version) : 0,
    },
    flags,
    moved: { enabled: mv.enabled === true, url: String(mv.url || '') },
    season: normalizeSeason(map.season),
    minVersion: {
      version: isVersion(map.min_version?.version) ? map.min_version.version : '',
      mode: map.min_version?.mode === 'block' ? 'block' : 'warn',
      message: String(map.min_version?.message || ''),
    },
    modules: {
      enabled: Array.isArray(map.modules?.enabled)
        ? [...new Set(map.modules.enabled.filter(k => SPORT_MODULES.some(m => m.key === k)))]
        : [],
    },
  };
}

// Liga/desliga um módulo na lista de liberados (sem repetir, na ordem de SPORT_MODULES).
export function toggleModule(enabled, key, on) {
  const set = new Set(enabled || []);
  if (on) set.add(key); else set.delete(key);
  return SPORT_MODULES.map(m => m.key).filter(k => set.has(k));
}

// Contas com o módulo liberado só para elas (app_metadata.beta_modules):
// [{ id, email, name }].
export async function fetchModuleBetaUsers(module) {
  const { data, error } = await db.rpc('admin_module_beta_users', { p_module: module });
  if (error) throw error;
  return (data || []).map(r => ({ id: r.bu_user, email: r.bu_email, name: r.bu_name }));
}

// Libera (on) ou tira (off) o módulo de uma conta. Vale na próxima renovação
// da sessão da pessoa (até 1 h) ou num novo login.
export async function setModuleBeta(userId, module, on) {
  const { error } = await db.rpc('admin_set_module_beta', { p_user: userId, p_module: module, p_on: !!on });
  if (error) throw error;
}

// Busca de contas para liberar (a mesma da lista de usuários): nome ou e-mail.
export async function searchBetaCandidates(term, limit = 8) {
  const q = String(term || '').trim();
  if (q.length < 3) return [];
  const { data, error } = await db.rpc('admin_list_users_page', {
    search: q, status_filter: null, page_size: limit, page_offset: 0, sort_by: 'created_desc', nivel_filter: null, meta_filter: null,
  });
  if (error) throw error;
  return (data || []).map(r => ({ id: r.id, email: r.email, name: [r.nome, r.sobrenome].filter(Boolean).join(' ') || r.email }));
}

// Números de cada módulo (admin_module_stats): { musculacao: {...}, corrida: {...} }.
export async function fetchModuleStats() {
  const { data, error } = await db.rpc('admin_module_stats');
  if (error) throw error;
  return Object.fromEntries((data || []).map(r => [r.ms_module, {
    users: Number(r.ms_users) || 0, new30: Number(r.ms_new30) || 0, program: Number(r.ms_program) || 0,
    runners30: Number(r.ms_runners30) || 0, runs30: Number(r.ms_runs30) || 0, km30: Number(r.ms_km30) || 0,
  }]));
}

// season: { enabled, periods: [{ theme, startsOn, endsOn }] }. Mesma leitura
// de normalizeSeason em app-react/src/lib/season.js, inclusive do formato
// antigo de um tema só ({ enabled, theme, startsOn, endsOn }).
function normalizeSeason(v = {}) {
  const list = Array.isArray(v.periods) ? v.periods : (v.theme ? [v] : []);
  const periods = list
    .filter(p => p && SEASON_THEMES.some(s => s.value === p.theme))
    .map(p => ({ theme: p.theme, startsOn: isDay(p.startsOn) ? p.startsOn : '', endsOn: isDay(p.endsOn) ? p.endsOn : '' }));
  return { enabled: v.enabled === true, periods };
}

// O app só liga o tema com as duas datas, e a final não pode vir antes.
export function isValidSeasonWindow(period) {
  return isDay(period.startsOn) && isDay(period.endsOn) && period.startsOn <= period.endsOn;
}

export function sortPeriods(periods) {
  return [...periods].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

// O que impede salvar a agenda ligada, ou ''. Períodos não podem se sobrepor:
// o app mostraria só o primeiro.
export function seasonScheduleError(season) {
  if (!season.enabled) return '';
  if (!season.periods.length) return 'Adicione pelo menos um período.';
  if (!season.periods.every(isValidSeasonWindow)) return 'Informe as duas datas de cada período, com o fim igual ou depois do começo.';
  const sorted = sortPeriods(season.periods);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startsOn <= sorted[i - 1].endsOn) {
      return `${seasonThemeLabel(sorted[i - 1].theme)} e ${seasonThemeLabel(sorted[i].theme)} se sobrepõem: um tem que terminar antes do outro começar.`;
    }
  }
  return '';
}

// Domingo de Páscoa (algoritmo gregoriano anônimo), em YYYY-MM-DD. Mesma conta
// de app-react/src/lib/easter.js (os dois apps não compartilham build).
export function easterDay(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDay(day, n) {
  const dt = new Date(`${day}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

// Agenda sugerida de um ano, cobrindo as janelas das conquistas de cada tema
// (SEASON_CHALLENGES em app-react/src/lib/season.js): Carnaval de sexta à
// Quarta de Cinzas, Páscoa da segunda da Semana Santa ao domingo seguinte e o
// Ano Novo de 27/12 a 07/01.
export function defaultSeasonPeriods(year) {
  const e = easterDay(year);
  return [
    { theme: 'carnaval', startsOn: shiftDay(e, -51), endsOn: shiftDay(e, -46) },
    { theme: 'pascoa', startsOn: shiftDay(e, -6), endsOn: shiftDay(e, 7) },
    { theme: 'namorados', startsOn: `${year}-06-05`, endsOn: `${year}-06-12` },
    { theme: 'festa_junina', startsOn: `${year}-06-13`, endsOn: `${year}-06-30` },
    { theme: 'outubro_rosa', startsOn: `${year}-10-01`, endsOn: `${year}-10-23` },
    { theme: 'halloween', startsOn: `${year}-10-24`, endsOn: `${year}-11-02` },
    { theme: 'novembro_azul', startsOn: `${year}-11-03`, endsOn: `${year}-11-30` },
    { theme: 'natal', startsOn: `${year}-12-01`, endsOn: `${year}-12-26` },
    { theme: 'ano_novo', startsOn: `${year}-12-27`, endsOn: `${year + 1}-01-07` },
  ];
}

// Soma a agenda sugerida do ano à atual: entra só o que ainda não terminou e
// não bate com nenhum período já agendado (que fica como o admin deixou).
export function withDefaultPeriods(periods, year, today) {
  const overlaps = (a, b) => isValidSeasonWindow(b) && a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
  const added = defaultSeasonPeriods(year).filter(p => p.endsOn >= today && !periods.some(q => overlaps(p, q)));
  return { periods: sortPeriods([...periods, ...added]), added: added.length };
}

// Situação da agenda hoje: 'desligado', 'no_ar' (com o tema), 'agendado'
// (nada no ar, mas há período por vir) ou 'encerrado'.
export function seasonStatus(season, today) {
  if (!season.enabled) return { key: 'desligado' };
  const valid = season.periods.filter(isValidSeasonWindow);
  const live = valid.find(p => today >= p.startsOn && today <= p.endsOn);
  if (live) return { key: 'no_ar', theme: live.theme };
  return { key: valid.some(p => p.startsOn > today) ? 'agendado' : 'encerrado' };
}

// O app só aceita endereço novo absoluto em https (ver movedTarget em app-react).
export function isValidMovedUrl(url) {
  return /^https:\/\/\S+$/i.test(String(url || '').trim());
}

// O app só abre link http(s) ou caminho relativo; avisa o admin antes de salvar.
export function isValidLink(url) {
  const u = String(url || '').trim();
  return u === '' || /^(https?:\/\/|\/)/i.test(u);
}

// Banner novo/editado muda de "versão": quem já fechou o aviso anterior volta a vê-lo.
export function nextBannerVersion(current, next) {
  // Mudar só o período não reabre o aviso para quem já fechou.
  const same = ['enabled', 'message', 'level', 'linkUrl', 'linkLabel'].every(k => current[k] === next[k]);
  return same ? current.version : current.version + 1;
}

export async function fetchSettings() {
  const { data, error } = await db.from('app_settings').select('key, value');
  if (error) throw error;
  return normalizeSettings(data);
}

// Grava a chave e registra no log de auditoria (quem mudou o quê).
export async function saveSetting(key, value, _adminId) {
  // A RPC grava a chave e a auditoria na mesma transação (adminId vem do JWT).
  const { error } = await db.rpc('admin_save_setting', { p_key: key, p_value: value });
  if (error) throw error;
}

// Usuários por versão do app e quantos ficam abaixo da mínima (Versão mínima).
export function versionShare(rows, min) {
  const list = (rows || []).filter(r => r.dimension === 'app_version' && r.value)
    .map(r => ({ version: r.value, users: Number(r.users) || 0 }))
    .sort((a, b) => compareVersions(b.version, a.version));
  const total = list.reduce((a, r) => a + r.users, 0);
  const below = min && isVersion(min) ? list.filter(r => compareVersions(r.version, min) < 0).reduce((a, r) => a + r.users, 0) : 0;
  return { list, total, below, latest: list[0]?.version || '' };
}
