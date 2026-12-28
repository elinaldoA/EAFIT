// Que tela cada notificação abre. Usado pelo service worker (sw.js) no toque
// da notificação e pela central de avisos (lib/inbox.js) — por isso este
// arquivo não importa nada do app: precisa rodar dentro do service worker.
//
// O push não diz pra onde vai; o que identifica o assunto é a `tag` que cada
// Edge Function já manda (supabase/functions/*) e, nos lembretes automáticos,
// o tipo da regra (engagement_rules.kind). Tipo novo de push: acrescente aqui.

// Título que o painel admin usa ao responder um feedback
// (app-admin/src/lib/feedback.js). Esse aviso chega sem tag e com kind
// 'aviso', igual a qualquer comunicado: só o título o distingue.
export const FEEDBACK_REPLY_TITLE = '💬 Resposta ao seu feedback';

// Lembretes automáticos (engagement_rules) que falam do treino.
const WORKOUT_KINDS = [
  'plan_expiring', 'first_workout', 'first_workout_late', 'no_plan', 'second_workout',
  'weekly_goal', 'workout_today', 'comeback', 'activation', 'welcome', 'dormant',
];

// Destinos: aba (hash), modo do app (quem é personal usa os dois) e o que a
// tela deve abrir — aba do Dashboard ou cartão do Perfil.
export const NAV_TARGETS = {
  treino: { mode: 'aluno', tab: 'treino' },
  agua: { mode: 'aluno', tab: 'hidratacao' },
  semana: { mode: 'aluno', tab: 'dash', dashTab: 'treinos' },
  recordes: { mode: 'aluno', tab: 'dash', dashTab: 'recordes' },
  amigos: { mode: 'aluno', tab: 'dash', dashTab: 'amigos' },
  peso: { mode: 'aluno', tab: 'perfil', profileCard: 'corpo' },
  nutricao: { mode: 'aluno', tab: 'nutricao' },
  // Lembrete de suplemento/medicamento e do injetável semanal: tela dedicada (menu Mais).
  suplementos: { mode: 'aluno', tab: 'suplementos' },
  // Lembrete de descanso: Dashboard → Corpo, onde fica Sono e recuperação.
  sono: { mode: 'aluno', tab: 'dash', dashTab: 'corpo' },
  // Resumo da semana de corrida: aba Início do EAFIT Run (em outro módulo o
  // hash não é uma aba e a tela inicial abre normalmente).
  corrida: { mode: 'aluno', tab: 'inicio' },
  // Avisos que convidam a correr (primeira corrida, sequência, volta): aba Gravar.
  gravar: { mode: 'aluno', tab: 'gravar' },
  // Avisos que convidam a caminhar (EAFIT Walk): aba Caminhar.
  caminhar: { mode: 'aluno', tab: 'caminhar' },
  // Avisos que convidam a pedalar (EAFIT Bike): aba Pedalar.
  pedalar: { mode: 'aluno', tab: 'pedalar' },
  // Desafios da comunidade do EAFIT Run, Walk e Bike (novo desafio, alguém passou você): aba Desafios.
  desafios: { mode: 'aluno', tab: 'desafios' },
  feedback: { mode: 'aluno', tab: 'perfil', profileCard: 'feedback' },
  // Cobrança do personal (véspera e dia do vencimento): Perfil → Meu personal, onde ficam as cobranças.
  cobranca: { mode: 'aluno', tab: 'perfil', profileCard: 'personal' },
  // Lembrete de aula vai pro aluno e pro personal: mantém o modo em que a
  // pessoa está. No modo Personal 'treino' não é aba e cai no Painel, onde
  // fica a agenda.
  aula: { tab: 'treino' },
  // Alertas, respostas e confirmações de aula aparecem na fila do Painel.
  personal_alunos: { mode: 'trainer', tab: 'painel' },
  personal_recados: { mode: 'trainer', tab: 'painel' },
  // Pedido de personal recusado: Perfil → Meu personal, onde fica "Sou personal trainer".
  personal_pedido: { mode: 'aluno', tab: 'perfil', profileCard: 'personal' },
  // Modo do programa (embaixador e influenciador): novos cadastros pelo link
  // (send-ambassador-alerts) e recados da equipe (admin-broadcast).
  programa: { mode: 'program', tab: 'resultados' },
  programa_recados: { mode: 'program', tab: 'recados' },
};

// Tipo de lembrete automático -> chave de destino (ou null).
export function kindTargetKey(kind) {
  if (kind === 'invite_friends') return 'amigos';
  if (kind === 'weekly_summary') return 'semana'; // cópia no app do e-mail semanal
  if (kind === 'protein_today') return 'nutricao';
  if (kind === 'run_comment' || kind === 'run_kudos') return 'corrida';
  if (/^club_(join|owner|closed|goal)$/.test(kind)) return 'desafios';
  if (kind === 'run_week' || kind === 'run_goal' || kind === 'walk_week' || kind === 'bike_week' || kind === 'bike_goal' || kind === 'walk_goal') return 'corrida';
  if (kind === 'bike_first' || kind === 'bike_comeback' || kind === 'bike_streak' || kind === 'bike_today') return 'pedalar';
  if (kind === 'walk_today' || kind === 'walk_first' || kind === 'walk_comeback' || kind === 'walk_streak') return 'caminhar';
  if (kind === 'run_challenge' || kind === 'walk_challenge' || kind === 'ride_challenge') return 'desafios';
  if (kind === 'run_first' || kind === 'run_streak' || kind === 'run_comeback' || kind === 'run_today') return 'gravar';
  if (kind === 'progress_photo') return 'peso'; // fotos moram em Evolução → Corpo
  if (kind === 'trainer_approved') return 'personal_alunos'; // acesso liberado: Painel do modo Personal
  if (kind === 'trainer_rejected') return 'personal_pedido';
  if (kind === 'seguranca') return 'recordes'; // resposta automática a relato de dor: histórico em Dashboard → Recordes
  return WORKOUT_KINDS.includes(kind) ? 'treino' : null;
}

const TAG_RULES = [
  [/^water-/, 'agua'],
  [/^(run|walk|ride)-challenge-/, 'desafios'],
  [/^run-social-/, 'corrida'], // comentário ou curtida: feed do Run
  [/^run-club-/, 'desafios'], // clubes ficam na aba Desafios
  [/^(streak-risk|inactivity)-/, 'treino'],
  [/^workout-water$/, 'treino'], // água durante o treino: volta para o treino em andamento
  [/^charge-late-/, 'personal_alunos'], // aluno em atraso: aviso para o personal
  [/^charge-/, 'cobranca'], // vencimento da cobrança: aviso para o aluno
  [/^weekly-summary-/, 'semana'],
  [/^(supp|injection)-/, 'suplementos'],
  [/^(sleep|breath)-/, 'sono'], // descanso e respiração ficam em Dashboard → Corpo
  [/^(meal|protein-gap|nutrition-week|fasting)-/, 'nutricao'], // refeição, proteína, resumo da semana e fim do jejum
  [/^friend-nudge-(corrida|caminhada|ciclismo)-/, 'desafios'], // nos módulos de esporte os amigos ficam em Desafios
  [/^friend-nudge-/, 'amigos'],
  [/^weight-update-/, 'peso'],
  [/^(discomfort-followup|pr|badge)-/, 'recordes'], // dores, recordes e conquistas ficam em Dashboard → Recordes
  [/^appt-response-/, 'personal_alunos'],
  [/^appt-/, 'aula'],
  [/^trainer-reply-/, 'personal_recados'],
  [/^trainer-message$/, 'treino'], // o recado novo aparece no topo da tela de Treino
  [/^trainer-(alerts|weekly)-/, 'personal_alunos'],
  [/^(program|influencer)-signups-/, 'programa'], // influencer-: tag antiga
  [/^(program|influencer)-message$/, 'programa_recados'], // recado da equipe (admin-broadcast)
];
const ENGAGEMENT_TAG = /^engagement-(.+)-\d{4}-\d{2}-\d{2}$/;

// Chave de destino de uma notificação, pela tag (ou pelo título, na resposta
// de feedback). null = comunicado sem tela própria: só abre o app.
export function pushTargetKey({ tag, title } = {}) {
  const value = typeof tag === 'string' ? tag : '';
  const engagement = value.match(ENGAGEMENT_TAG);
  if (engagement) return kindTargetKey(engagement[1]);
  const rule = TAG_RULES.find(([re]) => re.test(value));
  if (rule) return rule[1];
  return title === FEEDBACK_REPLY_TITLE ? 'feedback' : null;
}
