import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Guarda da exclusão de conta: toda coluna que aponta para auth.users nas
// migrations precisa ser apagada por supabase/functions/_shared/deleteUserData.ts
// (ou ser uma exceção explicada abaixo). Tabela nova com user_id sem entrar na
// lista deixaria dado pessoal para trás — ou travaria a exclusão do login.
const root = path.resolve(process.cwd(), '../supabase');
const migrationsDir = path.join(root, 'migrations');
const deleteSrc = fs.existsSync(path.join(root, 'functions/_shared/deleteUserData.ts'))
  ? fs.readFileSync(path.join(root, 'functions/_shared/deleteUserData.ts'), 'utf8')
  : '';

const sql = fs.existsSync(migrationsDir)
  ? fs.readdirSync(migrationsDir).sort().map(f => fs.readFileSync(path.join(migrationsDir, f), 'utf8')).join('\n')
  : '';

// tabelas criadas e depois removidas
const dropped = new Set([...sql.matchAll(/drop table (?:if exists )?(?:public\.)?(\w+)/gi)].map(m => m[1]));

// [tabela, coluna, ação do FK] para tudo que referencia auth.users
function userForeignKeys() {
  const out = [];
  const tableRe = /create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\);/g;
  for (const m of sql.matchAll(tableRe)) {
    for (const c of m[2].matchAll(/^\s*(\w+)\s+uuid[^\n]*?references\s+auth\.users\s*\(id\)([^\n,]*)/gm)) {
      out.push([m[1], c[1], /set null/i.test(c[2]) ? 'set null' : /cascade/i.test(c[2]) ? 'cascade' : 'no action']);
    }
  }
  for (const m of sql.matchAll(/alter table (?:public\.)?(\w+)\s+add column (?:if not exists )?(\w+) uuid[^;]*?references auth\.users\s*\(id\)([^;]*);/gi)) {
    out.push([m[1], m[2], /set null/i.test(m[3]) ? 'set null' : /cascade/i.test(m[3]) ? 'cascade' : 'no action']);
  }
  return out.filter(([t]) => !dropped.has(t));
}

const listed = new Set([...deleteSrc.matchAll(/\['(\w+)',\s*'(\w+)'\]/g)].map(m => `${m[1]}.${m[2]}`));

// Tratadas à parte em deleteUserData (por id do pai) ou fora da regra "dado do usuário".
const HANDLED_ELSEWHERE = new Set([
  'workouts.user_id', 'workout_plans.user_id', // filhas apagadas antes, por id
  'profiles.id', // apagado por último, pela coluna id
]);
// Autoria de admin: o registro fica, sem o autor (FK vira set null na migration 20261025020000).
const ADMIN_AUTHORSHIP = new Set(['admin_audit_log.admin_id', 'scheduled_broadcasts.created_by']);
// Ficam depois da exclusão da conta, por prazo certo. O lote é a prova do aceite do
// personal (12 meses); a migration 20270424050000 tira o FK criado em 20270424030000.
const RETAINED = new Set(['trainer_invite_batches.trainer_id']);
// Só a reserva de envio (chave do e-mail + id): sai junto com o login, por on delete cascade,
// que os dois fluxos de exclusão apagam logo depois de deleteUserData.
// Idem para o nonce do OAuth do painel (vale 10 minutos).
const CASCADE_ONLY = new Set(['send_claims.user_id', 'marketing_oauth_nonces.admin_id']);

describe('exclusão de conta cobre todas as tabelas do usuário', () => {
  const fks = userForeignKeys();

  it('a extração enxerga as migrations', () => {
    expect(fks.length).toBeGreaterThan(30);
    expect(listed.size).toBeGreaterThan(30);
  });

  it('toda coluna user->auth.users está na lista de exclusão (ou é exceção explícita)', () => {
    const missing = fks
      .filter(([, , action]) => action !== 'set null')
      .map(([t, c]) => `${t}.${c}`)
      .filter(k => !listed.has(k) && !HANDLED_ELSEWHERE.has(k) && !ADMIN_AUTHORSHIP.has(k) && !RETAINED.has(k) && !CASCADE_ONLY.has(k));
    expect(missing).toEqual([]);
  });

  it('colunas set null (autoria) não impedem a exclusão', () => {
    const blockers = fks
      .filter(([, , action]) => action === 'no action')
      .map(([t, c]) => `${t}.${c}`)
      .filter(k => !HANDLED_ELSEWHERE.has(k) && !listed.has(k));
    // os dois de admin ficam "no action" no CREATE TABLE e são corrigidos pela migration de FKs
    expect(blockers.sort()).toEqual([...ADMIN_AUTHORSHIP].sort());
    expect(sql).toMatch(/admin_audit_log[\s\S]*set null/);
  });

  it('o que é retido não entra na lista de exclusão e perdeu o FK em cascata', () => {
    expect([...RETAINED].filter(k => listed.has(k))).toEqual([]);
    expect(sql).toMatch(/alter table public\.trainer_invite_batches drop constraint/);
  });

  it('a lista não aponta para tabela que não existe mais', () => {
    const created = new Set([...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/gi)].map(m => m[1]));
    const ghosts = [...listed].map(k => k.split('.')[0]).filter(t => !created.has(t) || dropped.has(t));
    expect(ghosts).toEqual([]);
  });
});

// O backup (lib/exportData.js) é a portabilidade dos dados: toda tabela que
// guarda dado do usuário entra nele, ou está aqui com o motivo de ficar de fora.
describe('backup cobre as tabelas do usuário', () => {
  const exportSrc = fs.existsSync(path.resolve(process.cwd(), 'src/lib/exportData.js'))
    ? fs.readFileSync(path.resolve(process.cwd(), 'src/lib/exportData.js'), 'utf8')
    : '';
  const libSrc = ['bodyMeasurements', 'checkin', 'sleep', 'supplements', 'fasting', 'breathing', 'injections', 'challenges', 'friends', 'inbox', 'trainer', 'trainerInsights', 'trainerMessages', 'trainerAppointments', 'weightLog', 'waterLog', 'proteinLog', 'nutritionFoods', 'nutritionEntries', 'nutritionPlan', 'discomfort', 'exerciseNotes', 'exerciseMuscles', 'achievements', 'league']
    .map(f => fs.readFileSync(path.resolve(process.cwd(), `src/lib/${f}.js`), 'utf8')).join('\n');

  // tabela -> motivo de não estar no backup
  const NOT_IN_BACKUP = {
    walk_waitlist: 'pré-cadastro do lançamento do Walk: só o e-mail da própria conta, sem conteúdo do usuário',
    run_waitlist: 'pré-cadastro do lançamento do Run: só o e-mail da própria conta, sem conteúdo do usuário',
    push_subscriptions: 'dado técnico do aparelho (chaves de push), não é conteúdo do usuário',
    notification_log: 'controle interno de envio (as mensagens em si estão em notifications)',
    client_errors: 'diagnóstico técnico de erros do navegador',
    user_events: 'métrica de uso do app (telas e funcionalidades abertas), não é conteúdo do usuário',
    exercise_swaps: 'métrica de uso (trocas de exercício feitas no plano, para o ranking da biblioteca); o plano atual já está no backup',
    user_client: 'retrato técnico do aparelho (sistema, navegador, versão do app)',
    app_access_days: 'métrica de uso (dias em que abriu o app, com IP e localização aproximada), mesma natureza de user_client',
    app_access_log: 'métrica de uso (horário em que abriu o app, sem IP nem aparelho), mesma natureza de app_access_days',
    app_sessions: 'métrica de uso (duração e telas de cada visita ao app, com o identificador do navegador), mesma natureza de app_access_log',
    app_installs: 'métrica de instalação do app no aparelho (datas de instalação e de abertura pelo ícone)',
    app_install_baseline: 'marca interna de quem já tinha o app instalado antes da medição',
    push_stale_log: 'registro técnico de inscrição de notificação que deixou de funcionar',
    push_events: 'registro técnico de recebimento e clique de notificação, só para medir os envios',
    ambassador_referrals: 'registro interno de atribuição (por qual link de embaixador a conta foi criada)',
    admin_user_notes: 'anotações internas da equipe sobre a conta',
    admin_notify_prefs: 'preferência de relatório e alertas de quem é admin (configuração interna do painel)',
    account_deactivations: 'registro interno de conta desativada pelo admin (com a conta desativada não há login para exportar)',
    inactivity_surveys: 'controle de envio da pesquisa de inatividade; a resposta chega por link de e-mail, sem login, e o app não lê a tabela',
    feed_events: 'atividade já refletida em treinos/recordes; os amigos veem só apelido',
    feed_reactions: 'reações em publicações de terceiros',
    live_shares: 'transmissão temporária da posição durante uma corrida, apagada ao terminar; a corrida em si já vai em runs',
    run_clubs: 'os clubes vão em runClubs (pela função my_run_clubs, tabela fechada)',
    run_club_members: 'a participação vai em runClubs (pela função my_run_clubs)',
    run_challenge_members: 'só a adesão a um desafio do Run (tabela fechada); o progresso é calculado das corridas, que já vão em runs',
    walk_challenge_members: 'só a adesão a um desafio do Walk (tabela fechada); o progresso é calculado das caminhadas, que já vão em walks',
    ride_challenge_members: 'só a adesão a um desafio do Bike (tabela fechada); o progresso é calculado dos pedais, que já vão em rides',
    run_photos: 'fotos das corridas (arquivos no bucket privado run-photos); a corrida em si já vai em runs',
    segments: 'trechos criados a partir de uma corrida (percurso derivado do GPS que já vai em runs)',
    segment_efforts: 'tempos calculados automaticamente a partir das corridas, que já vão em runs',
    run_kudos: 'aplausos em corridas de amigos (reação a conteúdo de terceiros), mesma natureza de feed_reactions',
    feed_reports: 'denúncias de publicações (moderação interna do feed)',
    run_social_events: 'controle do push de comentários e curtidas (o conteúdo já está nos comentários e nos avisos)',
    run_club_events: 'controle do push dos clubes (o que a pessoa recebeu já está nos avisos)',
    friend_nudges: 'cutucadas entre amigos (só controle do limite diário; nada que a pessoa tenha criado para guardar)',
    friendships: 'a lista de amigos (apelido e status) vai em friends',
    friend_profiles: 'código e compartilhamento vão em friendProfile',
    challenge_members: 'participação vai em challenges',
    appointment_reminder_log: 'controle interno de lembretes enviados',
    trainer_charge_reminder_log: 'controle interno de lembretes de cobranca enviados',
    trainer_alert_log: 'controle interno de alertas do personal',
    incomplete_signup_emails: 'controle interno de e-mails de cadastro incompleto enviados',
    trainer_clients: 'o vínculo com o personal vai em trainer',
    trainer_invite_signups: 'registro interno de atribuição (por qual link de personal a conta foi criada)',
    trainer_appointments: 'as aulas do aluno vão em appointments',
    trainer_charges: 'as cobranças do aluno vão em charges (pela função my_charges); as que o personal registrou também são dele e ficam no modo personal',
    trainer_messages: 'a conversa vai em trainerMessages',
    admin_report_cards: 'cartões do relatório do admin no painel (preferência interna)',
    admin_access: 'permissões de admin no painel (controle interno da equipe)',
    trainer_requests: 'o pedido mais recente vai em trainerRequest (pela função my_trainer_request)',
    league_members: 'só a adesão à liga; os resultados de cada mês vão em leagueResults',
    survey_answers: 'as respostas vão em surveyAnswers (pela função my_survey_answers, junto com a pergunta)',
    trainer_notes: 'notas do personal sobre o aluno (do personal)',
    trainer_client_meta: 'etiquetas que o personal deu ao aluno (do personal, o aluno não vê)',
    trainer_goals: 'as metas vão em trainerGoals',
    trainer_templates: 'modelos do personal (modo personal)',
    trainer_quick_replies: 'respostas prontas do personal (modo personal)',
    trainer_scheduled_messages: 'recados agendados pelo personal (modo personal); os enviados ja viram trainer_messages',
    trainer_settings: 'ajustes do personal (modo personal)',
    trainer_invites: 'convites pendentes da importação por planilha (modo personal); dados de terceiros que o aluno ainda não aceitou, apagados em 30 dias',
    trainers: 'flag de acesso ao modo personal',
  };

  const tables = [...new Set([...listed].map(k => k.split('.')[0]))];

  it('toda tabela da lista de exclusão está no backup ou tem motivo para ficar fora', () => {
    const uncovered = tables.filter(t => !(t in NOT_IN_BACKUP) && !exportSrc.includes(`'${t}'`) && !libSrc.includes(`'${t}'`));
    expect(uncovered).toEqual([]);
  });

  it('as exceções não citam tabelas que já não existem', () => {
    expect(Object.keys(NOT_IN_BACKUP).filter(t => !tables.includes(t))).toEqual([]);
  });
});
