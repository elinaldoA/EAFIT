import { t, lang } from './i18n';
import { isFlagOn } from './appConfig';
import { isVoiceSupported } from './voice';
// Tutorial guiado do app: passos do aluno, do personal e do modo do programa
// (embaixador e influenciador) + controle de "já viu".
// Cada passo pode levar a uma aba (`tab`) e destacar um elemento (`target`, um
// seletor CSS). Se o elemento não existir na tela, o passo aparece centralizado.
// `dashTab` abre essa aba dentro da Evolução; `flag` e `when` escondem o passo
// quando o recurso está desligado (ver visibleSteps).
const DONE_KEY = 'eafit_tutorial_done';
export const TUTORIAL_EVENT = 'eafit:tutorial';

const nav = n => `.bottom-nav .nav-item:nth-child(${n})`;

export const STUDENT_STEPS = [
  {
    quick: true, icon: '👋', title: t('Bem-vindo ao EAFIT'),
    text: t('Vamos direto ao que importa: o seu primeiro treino. Dá pra pular a qualquer momento. Para conhecer todas as abas, abra o guia completo em Perfil → Ajuda.'),
  },
  {
    quick: true, tab: 'treino', target: '#page-treino .progress-card', icon: '🏋️', title: t('Seu treino da semana'),
    text: t('Aqui ficam o card "Treino de hoje" e a semana atual. Cada dia abre com os exercícios, séries, repetições e descanso. Marque as séries concluídas e anote a carga usada.'),
  },
  {
    tab: 'treino', target: '#page-treino .checkin', flag: 'checkin_diario', icon: '🙂', title: t('Como você está hoje?'),
    text: t('Antes de treinar, responda em 3 toques como estão sua energia, seu sono e seu humor. O app devolve uma dica do dia, e em Evolução você vê como isso muda ao longo das semanas.'),
  },
  {
    quick: true, tab: 'treino', icon: '⚡', title: t('Modo treino ao vivo'),
    text: t('Toque em "Treino de hoje" (ou no ⚡ de um dia) para treinar em tela cheia: um exercício por vez, descanso com cronômetro e alarme, e a tela sempre acesa. Use "▶ Ver execução" para ver o movimento. No cardio, o cronômetro marca a duração e você anota distância e ritmo.'),
  },
  {
    tab: 'treino', when: () => lang === 'pt' && isVoiceSupported(), icon: '🎙️', title: t('Treinador por voz'),
    text: t('Ligue o treinador e ele fala com você durante o treino: anuncia cada exercício, conta o descanso e comenta o seu andamento. Escolha voz feminina ou masculina, o tom e quanto ele fala (até o modo "à vontade") em Perfil → Treinador por voz.'),
  },
  {
    tab: 'treino', target: '#page-treino .toolbar', icon: '⚙️', title: t('Ajuste o treino'),
    text: t('Em "Editar treino" você muda séries e escolhe outro plano. Num exercício, "Trocar exercício" sugere alternativas do mesmo grupo muscular, numa biblioteca com 1000 exercícios. "Limpar" zera os checks e cargas da semana.'),
  },
  {
    tab: 'treino', target: '.topbar .inbox-bell', icon: '🔔', title: t('Avisos e lembretes'),
    text: t('No sino ficam os avisos do EAFIT, as respostas ao seu feedback e as notificações. Toque num aviso para ir direto à tela do assunto e marque como lido o que já viu. Ali também você liga os lembretes de treino e de água neste aparelho.'),
  },
  {
    tab: 'historico', target: nav(4), icon: '📅', title: t('Histórico'),
    text: t('O calendário mostra os dias treinados e marca os feriados nacionais. Toque num dia para ver a sessão e comparar cada exercício com a última vez que você o fez.'),
  },
  {
    tab: 'hidratacao', target: nav(2), icon: '💧', title: t('Hidratação'),
    text: t('A meta de água é calculada pelo seu peso. Registre copo, caneca, garrafa ou squeeze com um toque (dá pra desfazer) e acompanhe sua sequência de dias na meta.'),
  },
  {
    tab: 'nutricao', target: nav(3), icon: '🍎', title: t('Nutrição'),
    text: t('Veja suas metas diárias de calorias, proteína, carboidratos e gorduras, calculadas pelo seu perfil. Registre a proteína do dia com um toque, acompanhe os últimos 14 dias e consulte fontes de proteína.'),
  },
  {
    tab: 'dash', dashTab: 'treinos', target: nav(4), icon: '📈', title: t('Evolução'),
    text: t('Em Treinos ficam a retrospectiva do mês (com cartão para compartilhar), o avatar dos músculos trabalhados, os gráficos de carga e volume e as conquistas. Em Recordes, suas melhores cargas.'),
  },
  {
    tab: 'dash', dashTab: 'amigos', flag: 'desafios', icon: '🏆', title: t('Desafios com amigos'),
    text: t('Crie um desafio com prazo e mande o código, ou entre no de alguém. O placar conta os dias treinados no período, e os desafios oficiais do EAFIT também aparecem aqui.'),
  },
  {
    tab: 'dash', dashTab: 'corpo', target: '#page-dash .seg', icon: '📏', title: t('Seu corpo'),
    text: t('Na aba Corpo você acompanha a evolução do peso, as fotos de progresso e as medidas corporais (cintura, braço, coxa e outras), com a diferença desde o primeiro registro.'),
  },
  {
    tab: 'dash', dashTab: 'amigos', target: '#page-dash .seg', flag: 'amigos', icon: '🤜', title: t('Amigos'),
    text: t('Adicione amigos pelo código pessoal, dispute o ranking semanal e acompanhe o feed com os treinos deles — dá pra reagir a cada um.'),
  },
  {
    tab: 'perfil', target: nav(4), icon: '👤', title: t('Perfil e metas'),
    text: t('Atualize peso e altura e defina as metas semanais de treino e de água. Se o peso novo mudar sua faixa de IMC, o treino é ajustado sozinho.'),
  },
  {
    tab: 'perfil', icon: '🛠️', title: t('Do seu jeito'),
    text: t('Em Preferências você troca o idioma (português ou inglês), escolhe notificações e e-mails, pausa o plano numa viagem sem perder a sequência, tranca o app com a biometria do aparelho e exporta seus dados (CSV, backup ou relatório).'),
  },
  {
    tab: 'perfil', icon: '🤝', title: t('Tem personal?'),
    text: t('Em Perfil → "Meu personal", digite o código que ele te passou (ou abra o link de convite dele e autorize). Ele passa a montar seu treino e acompanhar sua evolução; os recados e as aulas marcadas por ele aparecem no Perfil e no topo do Treino.'),
  },
  {
    quick: true, tab: 'treino', icon: '🚀', title: t('Tudo pronto!'),
    text: t('Agora é só treinar: toque em "Começar treino". Instale o app na tela inicial para abrir rápido e usar sem internet. Quer conhecer as outras abas? Abra o guia completo em Perfil → Ajuda. Tem uma ideia ou achou um problema? Mande em Perfil → Enviar feedback.'),
  },
];

export const TRAINER_STEPS = [
  {
    icon: '🧑‍🏫', title: t('Bem-vindo, Personal'),
    text: t('Este é o seu painel: acompanhe alunos, monte treinos, crie desafios e mande recados. Dá pra pular e rever depois em Conta → Ajuda.'),
  },
  {
    tab: 'painel', target: nav(1), icon: '⚡', title: t('Painel do dia'),
    text: t('No topo, os números da carteira: alunos ativos, quantos treinaram na semana, a aderência média à meta e os planos vencendo. Em "Precisam de você" fica quem relatou dor forte, sumiu, respondeu um recado ou está com o plano vencido, do mais urgente ao menos. Toque no aluno para abrir a ficha. Logo abaixo, a agenda das próximas aulas.'),
  },
  {
    tab: 'painel', target: '.trainer-link', icon: '🔗', title: t('Seu link de divulgação'),
    text: t('Poste o link na bio, nos stories ou mande no WhatsApp. Quem cria a conta por ele recebe o pedido para autorizar você e já entra na sua lista. O card mostra as visitas e as contas criadas pelo link nos últimos 30 dias e quantos alunos entraram por ele.'),
  },
  {
    tab: 'alunos', target: nav(2), icon: '👥', title: t('Sua carteira de alunos'),
    text: t('Busque por nome, filtre por situação (atenção, plano vencendo, sem plano) ou por etiqueta e ordene por prioridade, nome ou aderência. Cada aluno mostra os dias treinados nas últimas 2 semanas, a meta da semana e o plano. Em "Selecionar" você manda um recado ou aplica uma etiqueta a vários alunos de uma vez.'),
  },
  {
    tab: 'alunos', icon: '📋', title: t('Ficha do aluno'),
    text: t('A ficha é dividida em abas. Resumo: frequência com as últimas 8 semanas, desconfortos, metas e anotações que só você vê. Treinos: séries registradas e sugestões de carga. Evolução: peso, medidas, check-ins e fotos. Plano: plano atual, histórico de ciclos e aulas. Conversa: recados com o aluno. No topo, etiquetas e atalhos.'),
  },
  {
    tab: 'alunos', icon: '🏋️', title: t('Monte e envie o treino'),
    text: t('Toque em "Treino" na ficha. Escolha os dias, os exercícios, as séries e as repetições, ou comece de um modelo. Copie um dia inteiro para outro, duplique exercícios e confira o volume de séries por grupo muscular antes de enviar. Ao enviar, o treino vira o plano ativo do aluno e ele recebe um recado avisando.'),
  },
  {
    tab: 'alunos', icon: '📅', title: t('Agenda de aulas'),
    text: t('Na aba Plano da ficha, marque data, hora, duração e local. O aluno é avisado e confirma ou recusa pelo app, e os dois recebem lembrete antes da aula. As próximas aulas aparecem na agenda do Painel.'),
  },
  {
    tab: 'modelos', target: nav(4), icon: '🧩', title: t('Modelos de treino'),
    text: t('Crie um modelo uma vez ("+ Novo modelo") e envie para vários alunos de uma só vez. "Editar" muda o próprio modelo; "Duplicar" cria uma cópia para ajustar sem mexer no original.'),
  },
  {
    tab: 'turma', target: nav(3), icon: '🏆', title: t('Turma: recados e desafios'),
    text: t('Em Recados, envie incentivos e orientações para todos ou para alunos escolhidos e veja quantos já leram. Em Desafios, crie desafios com nome e prazo para toda a turma ou só para alguns alunos e acompanhe o placar.'),
  },
  {
    tab: 'conta', target: nav(4), icon: '⚙️', title: t('Conta e alertas'),
    text: t('Ative as notificações neste aparelho e escolha os avisos: aluno sem treinar (você define o prazo), recorde de carga, relato de dor forte ou lesão e o resumo da semana, toda segunda. Os avisos chegam entre 8h e 20h. Quer treinar também? "Usar como aluno" troca para o app de treino.'),
  },
  {
    tab: 'painel', icon: '🚀', title: t('Tudo pronto!'),
    text: t('Comece convidando seu primeiro aluno, pelo link ou pelo código. Para rever este guia: Conta → Ajuda.'),
  },
];

// Modo do programa: mesmos passos para embaixador e influenciador, com o nome
// de cada um no título e no botão do topo.
function programSteps(influencer) {
  const button = influencer ? t('📣 Influenciador') : t('📣 Embaixador');
  return [
    {
      icon: '📣', title: influencer ? t('Bem-vindo, Influenciador') : t('Bem-vindo, Embaixador'),
      text: t('Este é o seu painel de divulgação do EAFIT: seu link, os números do que ele traz e textos prontos para postar. Dá pra pular e rever depois em Conta → Ajuda.'),
    },
    {
      tab: 'resultados', target: nav(1), icon: '📊', title: t('Resultados'),
      text: t('Acompanhe as metas (1, 5, 10, 25… cadastros, com um selo para cada uma), o ranking do mês com o seu grupo e veja as visitas ao seu link, quantas viraram conta e a conversão em 7, 30 ou 90 dias, além de onde veio cada cadastro. Por privacidade, aparecem só números, nunca quem se cadastrou.'),
    },
    {
      tab: 'divulgar', target: nav(2), icon: '🔗', title: t('Divulgar'),
      text: t('Copie seu link ou compartilhe pelo botão do canal onde vai postar (Instagram, WhatsApp, TikTok, YouTube): assim os Resultados mostram de onde vem cada cadastro.'),
    },
    {
      tab: 'divulgar', target: '.amb-qr', icon: '📱', title: t('QR Code e card de treino'),
      text: t('Baixe a imagem com o seu QR para a academia, eventos ou vídeos. E ao compartilhar um treino feito no modo aluno, o card já sai com o seu link e o seu QR.'),
    },
    {
      tab: 'divulgar', target: '.influencer-captions', icon: '✍️', title: t('Textos prontos e material'),
      text: t('Textos para bio, stories e WhatsApp com o seu link já no lugar, e logos, imagens e vídeos que a equipe EAFIT prepara para você baixar e postar.'),
    },
    {
      tab: 'recados', target: nav(3), icon: '💬', title: t('Recados da equipe'),
      text: t('Aqui chegam as campanhas, novidades e datas importantes que a equipe EAFIT manda para o seu grupo. O número na aba mostra os recados novos.'),
    },
    {
      tab: 'conta', target: nav(4), icon: '⚙️', title: t('Conta'),
      text: t('Ative as notificações para saber quando alguém criar conta pelo seu link ou chegar um recado. Aqui você escolhe se seu nome aparece no ranking e ficam seu código e o botão "Usar como aluno", que troca para o app de treino. Para voltar a este painel, toque em "{button}" no topo do app.', { button }),
    },
    {
      tab: 'resultados', icon: '🚀', title: t('Tudo pronto!'),
      text: t('Poste seu link e acompanhe aqui quem chega por ele. Para rever este guia: Conta → Ajuda.'),
    },
  ];
}

export const INFLUENCER_STEPS = programSteps(true);
export const AMBASSADOR_STEPS = programSteps(false);

export function stepsFor(role) {
  if (role === 'trainer') return TRAINER_STEPS;
  if (role === 'influencer') return INFLUENCER_STEPS;
  if (role === 'ambassador') return AMBASSADOR_STEPS;
  return STUDENT_STEPS;
}

// Passos que valem para quem está vendo: sem os recursos desligados no painel
// admin (`flag`) nem os que o aparelho não suporta (`when`).
// `quick`: tour curto da abertura automática (só os passos marcados com `quick`, quando o papel
// tem algum): leva ao primeiro treino em vez de passear por todas as abas. O guia completo
// continua em Perfil → Ajuda. A numeração dos passos (e o funil do painel) vem da lista completa.
export function visibleSteps(role, flags, { quick = false } = {}) {
  const all = stepsFor(role);
  const list = quick && all.some(s => s.quick) ? all.filter(s => s.quick) : all;
  return list.filter(s => (!s.flag || isFlagOn(flags, s.flag)) && (!s.when || s.when()));
}

function key(role, userId) {
  return `${DONE_KEY}:${role}:${userId}`;
}

export function hasSeenTutorial(role, userId) {
  try { return localStorage.getItem(key(role, userId)) === '1'; } catch { return true; }
}

export function markTutorialSeen(role, userId) {
  try { localStorage.setItem(key(role, userId), '1'); } catch { /* sem storage */ }
}

// Desfaz a marca (cadastro que falhou depois de marcar o tutorial como visto).
export function unmarkTutorialSeen(role, userId) {
  try { localStorage.removeItem(key(role, userId)); } catch { /* sem storage */ }
}

// Chamado pelos botões "Ver tutorial" (Perfil e Conta do personal).
export function startTutorial() {
  window.dispatchEvent(new CustomEvent(TUTORIAL_EVENT));
}
