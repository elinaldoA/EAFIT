import { fetchUsersPage } from './users';
import { fetchUsageStatus, fetchAll } from './activityUsage';

// Cadastros recentes para a tela "Usuários novos". Usa funções que o banco já
// tem: a lista paginada (do cadastro mais novo para o mais antigo) e o controle
// de uso, que diz quem nunca registrou treino, corrida ou caminhada.

export const PERIOD_OPTIONS = [
  { value: 1, label: 'Hoje' },
  { value: 7, label: '7 dias' },
  { value: 14, label: '14 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
];

const BATCH = 500;
const MAX_BATCHES = 40;

// 'AAAA-MM-DD' no fuso do Brasil.
export function dayInBrazil(date) {
  return new Date(date).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

// Primeiro dia de um período de `days` dias que termina em `today`.
export function startDay(today, days) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

// Contas criadas de `since` para cá: lê os lotes até passar dessa data.
async function fetchCreatedSince(since) {
  const byId = new Map(); // cadastro durante a leitura desloca os lotes: sem repetir
  for (let page = 0; page < MAX_BATCHES; page++) {
    const { rows } = await fetchUsersPage({ sort: 'created_desc', page, pageSize: BATCH });
    for (const r of rows) if (dayInBrazil(r.created_at) >= since) byId.set(r.id, r);
    const oldest = rows[rows.length - 1];
    if (rows.length < BATCH || dayInBrazil(oldest.created_at) < since) break;
  }
  return [...byId.values()];
}

// Novos do período (sem admins) e quantos foram no período anterior, do mesmo
// tamanho. `started` = já registrou alguma atividade.
export async function fetchNewUsers(days, now = new Date()) {
  const today = dayInBrazil(now);
  const since = startDay(today, days);
  const previousSince = startDay(today, days * 2);
  const [accounts, never] = await Promise.all([
    fetchCreatedSince(previousSince),
    fetchAll(fetchUsageStatus, { status: 'nunca' }),
  ]);
  const neverIds = new Set(never.map(r => r.id));
  const people = accounts.filter(a => !a.is_admin);
  const rows = people
    .filter(a => dayInBrazil(a.created_at) >= since)
    .map(a => ({
      ...a,
      name: [a.nome, a.sobrenome].filter(Boolean).join(' ') || a.apelido || a.email,
      confirmed: Boolean(a.email_confirmed_at),
      started: !neverIds.has(a.id),
    }));
  return { rows, previous: people.length - rows.length };
}

export const FILTERS = {
  '': () => true,
  confirmados: r => r.confirmed,
  nao_confirmados: r => !r.confirmed,
  comecaram: r => r.started,
  sem_registro: r => !r.started,
};

export const NEW_USERS_CSV = [
  { key: 'email', label: 'Email' },
  { key: 'name', label: 'Nome' },
  { key: 'created_at', label: 'CriadoEm' },
  { key: 'confirmed', label: 'EmailConfirmado' },
  { key: 'started', label: 'JaRegistrouAtividade' },
  { key: 'nivel', label: 'Nivel' },
  { key: 'meta', label: 'Meta' },
  { key: 'last_sign_in_at', label: 'UltimoLogin' },
];
