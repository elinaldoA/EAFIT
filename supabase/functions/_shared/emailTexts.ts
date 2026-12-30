// Textos dos e-mails enviados pelas Edge Functions (boas-vindas, conta
// excluída), em pt e en. Separado das funções pra ser testável sem rede; o
// visual vem de emailLayout.ts. Os e-mails do login (redefinição de senha,
// confirmação, avisos de segurança) ficam em supabase/templates/build.ts.
import { APP_URL, type EmailContent } from './emailLayout.ts';
import { INACTIVITY_REASONS, type InactivityReason, reasonLabel } from './inactivity.ts';
import type { Lang } from './lang.ts';
import type { Sport } from './sport.ts';
import type { WhyEmail } from './weeklyEmails.ts';

// Primeiro nome da pessoa (user_metadata.nome, com o apelido como alternativa),
// pra chamá-la pelo nome nos e-mails. Vazio quando a conta não tem nome.
export function firstNameOf(meta: unknown): string {
  const m = (meta ?? {}) as { nome?: unknown; apelido?: unknown };
  for (const v of [m.nome, m.apelido]) {
    if (typeof v !== 'string') continue;
    const first = v.trim().split(/\s+/)[0];
    if (first) return (first.charAt(0).toLocaleUpperCase() + first.slice(1)).slice(0, 30);
  }
  return '';
}

// Abre o texto com uma saudação pelo nome; sem nome, devolve o conteúdo como está.
function greet(lang: Lang, name: string | undefined, content: EmailContent): EmailContent {
  if (!name) return content;
  const hello = lang === 'en' ? `Hi ${name}!` : `Oi, ${name}!`;
  return { ...content, paragraphs: [hello, ...content.paragraphs] };
}

export function welcomeEmail(lang: Lang, name?: string, sport: Sport = 'musculacao'): EmailContent {
  const base = welcomeBase(lang, name);
  if (sport === 'musculacao') return greet(lang, name, base);
  if (sport === 'caminhada') {
    const walkEn = lang === 'en';
    return greet(lang, name, {
      ...base,
      paragraphs: [
        walkEn
          ? 'So glad you are here! With EAFIT you record your walks with GPS and steps, hit your daily goal, keep your streak going and take on challenges with friends.'
          : 'Que bom ter você por aqui! No EAFIT você registra suas caminhadas com GPS e passos, bate a meta do dia, mantém a sequência e entra em desafios com os amigos.',
        ...base.paragraphs.slice(1),
      ],
    });
  }
  if (sport === 'ciclismo') {
    const bikeEn = lang === 'en';
    return greet(lang, name, {
      ...base,
      paragraphs: [
        bikeEn
          ? 'So glad you are here! With EAFIT you record your rides with GPS, see your speed, climbing and route, take on challenges with friends and watch your progress grow.'
          : 'Que bom ter você por aqui! No EAFIT você grava seus pedais com GPS, vê velocidade, subida e percurso, entra em desafios com os amigos e acompanha a sua evolução.',
        ...base.paragraphs.slice(1),
      ],
      footnote: bikeEn
        ? 'Turn on notifications in the app and we will remind you to ride.'
        : 'Ative as notificações no app e a gente te lembra de pedalar.',
    });
  }
  const en = lang === 'en';
  return greet(lang, name, {
    ...base,
    paragraphs: [
      en
        ? 'So glad you are here! With EAFIT you record your runs with GPS, see your pace and route, take on challenges with friends and watch your progress grow.'
        : 'Que bom ter você por aqui! No EAFIT você grava suas corridas com GPS, vê ritmo e percurso, entra em desafios com os amigos e acompanha a sua evolução.',
      ...base.paragraphs.slice(1),
    ],
    footnote: en
      ? 'Turn on notifications in the app and we will remind you to run.'
      : 'Ative as notificações no app e a gente te lembra de correr.',
  });
}

function welcomeBase(lang: Lang, name?: string): EmailContent {
  return (lang === 'en'
    ? {
      subject: name ? `Welcome to EAFIT, ${name}!` : 'Welcome to EAFIT',
      preheader: 'Your account is ready. Here is how to get started.',
      eyebrow: 'Welcome',
      heading: 'Your account is ready',
      paragraphs: [
        'So glad you are here! With EAFIT you get a training plan made for you, you can log your loads and records, keep track of your water and watch your progress grow.',
        'Tip: to keep the app one tap away, open eafit.com.br/app on your phone and choose Install (or Add to Home Screen). Once installed, it even works without internet.',
        'Any question along the way? Just reply to this email, a real person reads it.',
      ],
      cta: { label: 'Open the app', url: APP_URL },
      footnote: 'Turn on notifications in the app and we will remind you of your workouts and your water.',
    }
    : {
      subject: name ? `Boas-vindas ao EAFIT, ${name}!` : 'Boas-vindas ao EAFIT',
      preheader: 'Sua conta está pronta. Veja como começar.',
      eyebrow: 'Boas-vindas',
      heading: 'Sua conta está pronta',
      paragraphs: [
        'Que bom ter você por aqui! No EAFIT você recebe um plano de treino feito pra você, registra suas cargas e recordes, acompanha a água do dia e vê a sua evolução crescer.',
        'Uma dica: pra deixar o app a um toque de distância, abra eafit.com.br/app no celular e escolha Instalar (ou Adicionar à tela de início). Depois de instalado, ele funciona até sem internet.',
        'Ficou com alguma dúvida? É só responder a este e-mail, tem uma pessoa de verdade lendo.',
      ],
      cta: { label: 'Abrir o app', url: APP_URL },
      footnote: 'Ative as notificações no app e a gente te lembra dos treinos e da água.',
    }) as EmailContent;
}

export function accountDeletedEmail(lang: Lang, name?: string): EmailContent {
  return greet(lang, name, lang === 'en'
    ? {
      subject: 'Your EAFIT account was deleted',
      preheader: 'We confirm your account and data were deleted.',
      eyebrow: 'Account',
      heading: 'Your account was deleted',
      paragraphs: [
        'We are sorry to see you go. As you asked, your EAFIT account was deleted, and your workouts, measurements and other data were erased for good.',
        'Thank you for the time you spent with us. If you ever want to come back, the door is open: just create a new account.',
      ],
      footnote: 'Was this not you? Reply to this email as soon as possible and we will help.',
      reason: 'You are receiving this email because you had an EAFIT account.',
    }
    : {
      subject: 'Sua conta no EAFIT foi excluída',
      preheader: 'Confirmamos a exclusão da sua conta e dos seus dados.',
      eyebrow: 'Conta',
      heading: 'Sua conta foi excluída',
      paragraphs: [
        'Poxa, vamos sentir sua falta. Como você pediu, sua conta no EAFIT foi excluída, e seus treinos, medidas e demais dados foram apagados de vez.',
        'Obrigado pelo tempo que você passou com a gente. Se um dia quiser voltar, a porta está aberta: é só criar uma conta nova.',
      ],
      footnote: 'Não foi você? Responda a este e-mail o quanto antes que a gente te ajuda.',
      reason: 'Você está recebendo este e-mail porque tinha uma conta no EAFIT.',
    });
}

// Resumo da semana passada (mesmos números do push de segunda de manhã:
// treinos concluídos, meta semanal e soma das cargas).
export type WeeklyExtras = {
  proteinDays?: number; // dias da semana com proteína registrada
  proteinAvg?: number; // média (g) nesses dias
  kcalDays?: number; // dias da semana com calorias registradas
  kcalAvg?: number; // média (kcal) nesses dias
  weightDelta?: number | null; // kg: último peso da semana menos o último anterior
};

// Linha extra do resumo (nutrição e peso); null quando não há nada a dizer.
export function weeklyExtrasLine(lang: Lang, extras: WeeklyExtras = {}): string | null {
  const en = lang === 'en';
  const parts: string[] = [];
  if (extras.proteinDays && extras.proteinDays > 0) {
    const avg = Math.round(extras.proteinAvg || 0);
    parts.push(en
      ? `you logged protein on ${extras.proteinDays} ${extras.proteinDays === 1 ? 'day' : 'days'}, averaging ${avg} g`
      : `você registrou proteína em ${extras.proteinDays} ${extras.proteinDays === 1 ? 'dia' : 'dias'}, com média de ${avg} g`);
  }
  if (extras.kcalDays && extras.kcalDays > 0 && extras.kcalAvg) {
    const kcal = Math.round(extras.kcalAvg);
    parts.push(en
      ? `your calories averaged ${kcal} kcal a day over ${extras.kcalDays} ${extras.kcalDays === 1 ? 'day' : 'days'}`
      : `suas calorias ficaram em média ${kcal} kcal por dia em ${extras.kcalDays} ${extras.kcalDays === 1 ? 'dia' : 'dias'}`);
  }
  if (typeof extras.weightDelta === 'number' && Number.isFinite(extras.weightDelta)) {
    const d = Math.round(extras.weightDelta * 10) / 10;
    const abs = Math.abs(d).toFixed(1).replace('.', en ? '.' : ',');
    parts.push(d === 0
      ? (en ? 'your weight held steady' : 'seu peso ficou estável')
      : en ? `your weight ${d < 0 ? 'dropped' : 'rose'} ${abs} kg` : `seu peso ${d < 0 ? 'caiu' : 'subiu'} ${abs} kg`);
  }
  if (!parts.length) return null;
  const text = parts.join(en ? ' and ' : ' e ');
  return en ? `Also: ${text}.` : `Além disso: ${text}.`;
}

export function weeklySummaryEmail(lang: Lang, count: number, goal: number, volume: number, extras: WeeklyExtras = {}, name?: string): EmailContent {
  const hit = count >= goal;
  const content = weeklySummaryBase(lang, count, goal, volume, hit);
  const extra = weeklyExtrasLine(lang, extras);
  if (extra) content.paragraphs.splice(1, 0, extra);
  return greet(lang, name, content);
}

function weeklySummaryBase(lang: Lang, count: number, goal: number, volume: number, hit: boolean): EmailContent {
  return lang === 'en'
    ? {
      subject: hit ? 'Weekly goal hit! Your week on EAFIT' : 'Your week on EAFIT',
      preheader: `${count} of ${goal} workouts completed last week.`,
      eyebrow: 'Weekly summary',
      heading: hit ? 'Weekly goal hit!' : 'Your week in numbers',
      paragraphs: [
        `Last week you completed ${count} of the ${goal} workouts in your weekly goal, with ${volume} kg of total volume.`,
        hit ? 'Congrats, that is real consistency! Let us keep this pace going this week.' : 'No stress, every week is a fresh start. How about one more workout than last week?',
      ],
      cta: { label: 'See my progress', url: `${APP_URL}#dash` },
    }
    : {
      subject: hit ? 'Meta semanal batida! Sua semana no EAFIT' : 'Sua semana no EAFIT',
      preheader: `${count} de ${goal} treinos concluídos na semana passada.`,
      eyebrow: 'Resumo semanal',
      heading: hit ? 'Meta semanal batida!' : 'Sua semana em números',
      paragraphs: [
        `Na semana passada você concluiu ${count} dos ${goal} treinos da sua meta semanal, com ${volume} kg de volume total.`,
        hit ? 'Parabéns, isso é constância de verdade! Vamos manter esse ritmo nesta semana.' : 'Sem pressão, toda semana é um recomeço. Que tal um treino a mais que na anterior?',
      ],
      cta: { label: 'Ver minha evolução', url: `${APP_URL}#dash` },
    };
}

// Km com uma casa decimal no idioma: "12,3" em português, "12.3" em inglês.
function kmText(lang: Lang, meters: number): string {
  const text = (Math.round(meters / 100) / 10).toFixed(1);
  return lang === 'en' ? text : text.replace('.', ',');
}

// Resumo semanal de quem está no módulo de corrida: km e corridas da semana
// passada, comparação com a anterior e, se a pessoa definiu, a meta de km.
export function runWeeklySummaryEmail(
  lang: Lang, meters: number, runs: number, prevMeters: number, goalKm: number | null, name?: string,
): EmailContent {
  const km = kmText(lang, meters);
  const change = prevMeters > 0 ? Math.round(((meters - prevMeters) / prevMeters) * 100) : null;
  const hit = goalKm !== null && meters >= goalKm * 1000;
  const en = lang === 'en';

  const compare = change === null ? null
    : change > 0 ? (en ? `That is ${change}% more than the week before.` : `Foram ${change}% a mais que na semana anterior.`)
    : change < 0 ? (en ? `That is ${-change}% less than the week before. No stress, every week is a fresh start.` : `Foram ${-change}% a menos que na semana anterior. Sem pressão, toda semana é um recomeço.`)
    : (en ? 'Same as the week before: nice consistency.' : 'O mesmo da semana anterior: boa constância.');
  const goal = goalKm === null ? null
    : hit ? (en ? `You hit your goal of ${kmText(lang, goalKm * 1000)} km. Congrats!` : `Você bateu a meta de ${kmText(lang, goalKm * 1000)} km. Parabéns!`)
      : (en ? `Your goal was ${kmText(lang, goalKm * 1000)} km: ${kmText(lang, goalKm * 1000 - meters)} km to go.` : `Sua meta era de ${kmText(lang, goalKm * 1000)} km: faltaram ${kmText(lang, goalKm * 1000 - meters)} km.`);

  const lines = en
    ? [`Last week you ran ${km} km in ${runs} ${runs === 1 ? 'run' : 'runs'}.`, compare, goal, 'How about scheduling your next run?']
    : [`Na semana passada você correu ${km} km em ${runs} ${runs === 1 ? 'corrida' : 'corridas'}.`, compare, goal, 'Que tal marcar a sua próxima corrida?'];

  return greet(lang, name, en
    ? {
      subject: hit ? 'Weekly goal hit! Your running week on EAFIT' : 'Your running week on EAFIT',
      preheader: `${km} km in ${runs} ${runs === 1 ? 'run' : 'runs'} last week.`,
      eyebrow: 'Weekly summary',
      heading: hit ? 'Weekly goal hit!' : 'Your running week',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'See my week', url: `${APP_URL}#inicio` },
    }
    : {
      subject: hit ? 'Meta semanal batida! Sua semana de corrida no EAFIT' : 'Sua semana de corrida no EAFIT',
      preheader: `${km} km em ${runs} ${runs === 1 ? 'corrida' : 'corridas'} na semana passada.`,
      eyebrow: 'Resumo semanal',
      heading: hit ? 'Meta semanal batida!' : 'Sua semana de corrida',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'Ver minha semana', url: `${APP_URL}#inicio` },
    });
}

// Resumo semanal de quem está no módulo de caminhada: passos e caminhadas da
// semana passada, com a comparação com a semana anterior.
export function walkWeeklySummaryEmail(
  lang: Lang, steps: number, walks: number, prevSteps: number, name?: string,
): EmailContent {
  const en = lang === 'en';
  const fmt = (n: number) => Math.round(n).toLocaleString(en ? 'en-US' : 'pt-BR');
  const change = prevSteps > 0 ? Math.round(((steps - prevSteps) / prevSteps) * 100) : null;
  const compare = change === null ? null
    : change > 0 ? (en ? `That is ${change}% more than the week before.` : `Foram ${change}% a mais que na semana anterior.`)
    : change < 0 ? (en ? `That is ${-change}% less than the week before. No stress, every week is a fresh start.` : `Foram ${-change}% a menos que na semana anterior. Sem pressão, toda semana é um recomeço.`)
    : (en ? 'Same as the week before: nice consistency.' : 'O mesmo da semana anterior: boa constância.');
  const lines = en
    ? [`Last week you took ${fmt(steps)} steps in ${walks} ${walks === 1 ? 'walk' : 'walks'}.`, compare, 'How about planning your next walk?']
    : [`Na semana passada você deu ${fmt(steps)} passos em ${walks} ${walks === 1 ? 'caminhada' : 'caminhadas'}.`, compare, 'Que tal marcar a sua próxima caminhada?'];

  return greet(lang, name, en
    ? {
      subject: 'Your walking week on EAFIT',
      preheader: `${fmt(steps)} steps in ${walks} ${walks === 1 ? 'walk' : 'walks'} last week.`,
      eyebrow: 'Weekly summary',
      heading: 'Your walking week',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'See my week', url: `${APP_URL}#inicio` },
    }
    : {
      subject: 'Sua semana de caminhada no EAFIT',
      preheader: `${fmt(steps)} passos em ${walks} ${walks === 1 ? 'caminhada' : 'caminhadas'} na semana passada.`,
      eyebrow: 'Resumo semanal',
      heading: 'Sua semana de caminhada',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'Ver minha semana', url: `${APP_URL}#inicio` },
    });
}

// Resumo semanal de quem está no módulo de ciclismo: km e pedais da semana
// passada, com a comparação com a semana anterior.
export function bikeWeeklySummaryEmail(
  lang: Lang, meters: number, rides: number, prevMeters: number, name?: string,
): EmailContent {
  const en = lang === 'en';
  const km = (meters / 1000).toLocaleString(en ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 });
  const change = prevMeters > 0 ? Math.round(((meters - prevMeters) / prevMeters) * 100) : null;
  const compare = change === null ? null
    : change > 0 ? (en ? `That is ${change}% more than the week before.` : `Foram ${change}% a mais que na semana anterior.`)
    : change < 0 ? (en ? `That is ${-change}% less than the week before. No stress, every week is a fresh start.` : `Foram ${-change}% a menos que na semana anterior. Sem pressão, toda semana é um recomeço.`)
    : (en ? 'Same as the week before: nice consistency.' : 'O mesmo da semana anterior: boa constância.');
  const lines = en
    ? [`Last week you rode ${km} km in ${rides} ${rides === 1 ? 'ride' : 'rides'}.`, compare, 'How about planning your next ride?']
    : [`Na semana passada você pedalou ${km} km em ${rides} ${rides === 1 ? 'pedal' : 'pedais'}.`, compare, 'Que tal marcar o seu próximo pedal?'];

  return greet(lang, name, en
    ? {
      subject: 'Your riding week on EAFIT',
      preheader: `${km} km in ${rides} ${rides === 1 ? 'ride' : 'rides'} last week.`,
      eyebrow: 'Weekly summary',
      heading: 'Your riding week',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'See my week', url: `${APP_URL}#inicio` },
    }
    : {
      subject: 'Sua semana de pedal no EAFIT',
      preheader: `${km} km em ${rides} ${rides === 1 ? 'pedal' : 'pedais'} na semana passada.`,
      eyebrow: 'Resumo semanal',
      heading: 'Sua semana de pedal',
      paragraphs: lines.filter((l): l is string => !!l),
      cta: { label: 'Ver minha semana', url: `${APP_URL}#inicio` },
    });
}

// Convite pra voltar: quem parou há 1 a 4 semanas, ou criou a conta e ainda
// não fez o primeiro treino.
export function comebackEmail(lang: Lang, days: number, neverTrained: boolean, name?: string): EmailContent {
  if (neverTrained) {
    return greet(lang, name, lang === 'en'
      ? {
        subject: 'Your first workout is waiting',
        preheader: 'It only takes a few minutes to start.',
        eyebrow: 'Getting started',
        heading: 'Your first workout is waiting',
        paragraphs: [
          'You created your EAFIT account, but have not logged a workout yet. No rush: in a few minutes the app builds your plan and you can do the first one. We are rooting for you!',
        ],
        cta: { label: 'Start my first workout', url: `${APP_URL}#treino` },
      }
      : {
        subject: 'Seu primeiro treino está esperando',
        preheader: 'Leva poucos minutos pra começar.',
        eyebrow: 'Primeiros passos',
        heading: 'Seu primeiro treino está esperando',
        paragraphs: [
          'Você criou sua conta no EAFIT, mas ainda não registrou nenhum treino. Sem pressa: em poucos minutos o app monta o seu plano e você já faz o primeiro. A gente torce por você!',
        ],
        cta: { label: 'Começar meu primeiro treino', url: `${APP_URL}#treino` },
      });
  }
  return greet(lang, name, lang === 'en'
    ? {
      subject: name ? `${name}, we miss you at EAFIT` : 'We miss you at EAFIT',
      preheader: `It has been ${days} days since your last workout.`,
      eyebrow: 'Come back',
      heading: 'How about getting back to it today?',
      paragraphs: [
        `It has been ${days} days since your last workout. Your plan, your loads and your history are right where you left them.`,
        'Life gets busy, it happens to everyone. One short workout is enough to get back into the rhythm, and we will be here with you.',
      ],
      cta: { label: 'Open the workout of the day', url: `${APP_URL}#treino` },
    }
    : {
      subject: name ? `${name}, sentimos sua falta no EAFIT` : 'Sentimos sua falta no EAFIT',
      preheader: `Já são ${days} dias desde o seu último treino.`,
      eyebrow: 'Hora de voltar',
      heading: 'Que tal voltar hoje?',
      paragraphs: [
        `Já são ${days} dias desde o seu último treino. Seu plano, suas cargas e seu histórico estão do jeito que você deixou.`,
        'A vida corre, acontece com todo mundo. Um treino curto já basta pra retomar o ritmo, e a gente está aqui com você.',
      ],
      cta: { label: 'Abrir o treino de hoje', url: `${APP_URL}#treino` },
    });
}

// Ativação (activation.ts): quem criou a conta e ainda não finalizou nenhum
// treino. Passo 1 no 2º dia (o plano já está pronto), passo 2 no 5º (treino
// curto, sem cobrança).
export function activationEmail(lang: Lang, step: 1 | 2, name?: string): EmailContent {
  const en = lang === 'en';
  if (step === 1) {
    return greet(lang, name, en
      ? {
        subject: 'Your EAFIT plan is ready',
        preheader: 'Your first workout is one tap away.',
        eyebrow: 'Getting started',
        heading: 'Your plan is ready. Time for workout number 1.',
        paragraphs: [
          'Your account is set up and your plan is waiting. Open the app, pick today’s workout and tick off the first set. Everything else builds from there.',
          'Do not wait for the perfect day: a short workout already counts and starts your streak.',
        ],
        cta: { label: 'Start my first workout', url: `${APP_URL}#treino` },
      }
      : {
        subject: 'Seu plano no EAFIT está pronto',
        preheader: 'Seu primeiro treino está a um toque.',
        eyebrow: 'Primeiros passos',
        heading: 'Seu plano está pronto. Hora do treino número 1.',
        paragraphs: [
          'Sua conta está configurada e o seu plano já está esperando. Abra o app, escolha o treino de hoje e marque a primeira série. O resto vem a partir daí.',
          'Não espere o dia perfeito: um treino curto já conta e começa a sua sequência.',
        ],
        cta: { label: 'Começar meu primeiro treino', url: `${APP_URL}#treino` },
      });
  }
  return greet(lang, name, en
    ? {
      subject: 'Just 15 minutes is enough to start',
      preheader: 'No pressure, only a first step.',
      eyebrow: 'No pressure',
      heading: 'Just 15 minutes is enough to start',
      paragraphs: [
        'Starting is the hardest part. Open the app, do only the first exercises of the workout and stop when you want: whatever you finish is saved.',
        'You can adjust the plan or ask for a swap any time. We are here with you.',
      ],
      cta: { label: 'Open today’s workout', url: `${APP_URL}#treino` },
    }
    : {
      subject: 'Só 15 minutos já bastam para começar',
      preheader: 'Sem pressão, só um primeiro passo.',
      eyebrow: 'Sem pressão',
      heading: 'Só 15 minutos já bastam para começar',
      paragraphs: [
        'Começar é a parte mais difícil. Abra o app, faça só os primeiros exercícios do treino e pare quando quiser: o que você concluir fica salvo.',
        'Você pode ajustar o plano ou pedir uma troca de exercício quando quiser. A gente está aqui com você.',
      ],
      cta: { label: 'Abrir o treino de hoje', url: `${APP_URL}#treino` },
    });
}

// Cadastro incompleto (incompleteSignup.ts): 'confirm' = não confirmou o
// e-mail; 'profile' = confirmou, mas não terminou o onboarding. Três passos,
// do convite simples ao último aviso. O botão abre o app: quem não confirmou
// cai na tela de login, que oferece "Reenviar link de confirmação" (o link do
// primeiro e-mail expira); quem confirmou cai direto no onboarding.
export function incompleteSignupEmail(lang: Lang, kind: 'confirm' | 'profile', step: 1 | 2 | 3, name?: string): EmailContent {
  const en = lang === 'en';
  const i = step - 1;
  if (kind === 'confirm') {
    const subject = en
      ? ['Confirm your email to start with EAFIT', 'Your EAFIT account is still waiting', 'Last reminder: confirm your EAFIT account']
      : ['Confirme seu e-mail para começar no EAFIT', 'Sua conta no EAFIT ainda está esperando', 'Último lembrete: confirme sua conta no EAFIT'];
    const heading = en
      ? ['Just one step left to get in', 'Your account is almost ready', 'Your account is still one tap away']
      : ['Falta só um passo para entrar', 'Sua conta está quase pronta', 'Sua conta está a um toque de distância'];
    return greet(lang, name, en
      ? {
        subject: subject[i],
        preheader: 'Confirm your email and start your training.',
        eyebrow: 'Finish signing up',
        heading: heading[i],
        paragraphs: [
          'You created your EAFIT account, but your email has not been confirmed yet, and without that you cannot log in.',
          'Open the app and tap “Resend confirmation link” to get a fresh one (the first link may have expired). If it does not show up, check your spam folder.',
          ...(step === 3 ? ['This is our last reminder. Whenever you are ready, your account will be here.'] : []),
        ],
        cta: { label: 'Confirm my account', url: APP_URL },
      }
      : {
        subject: subject[i],
        preheader: 'Confirme seu e-mail e comece a treinar.',
        eyebrow: 'Conclua seu cadastro',
        heading: heading[i],
        paragraphs: [
          'Você criou sua conta no EAFIT, mas o seu e-mail ainda não foi confirmado, e sem isso não dá para entrar.',
          'Abra o app e toque em “Reenviar link de confirmação” para receber um link novo (o primeiro pode ter expirado). Se não chegar, olhe a caixa de spam.',
          ...(step === 3 ? ['Este é o nosso último lembrete. Quando você quiser, sua conta vai estar aqui.'] : []),
        ],
        cta: { label: 'Confirmar minha conta', url: APP_URL },
      });
  }
  const subject = en
    ? ['Finish your EAFIT profile in 1 minute', 'Your EAFIT plan is waiting for you', 'Last reminder: finish your EAFIT profile']
    : ['Conclua seu perfil no EAFIT em 1 minuto', 'Seu plano no EAFIT está esperando por você', 'Último lembrete: conclua seu perfil no EAFIT'];
  const heading = en
    ? ['Your account is ready, just tell us about you', 'Your plan is one minute away', 'Your plan is still waiting']
    : ['Sua conta está pronta, falta só se apresentar', 'Seu plano está a um minuto de distância', 'Seu plano continua esperando'];
  return greet(lang, name, en
    ? {
      subject: subject[i],
      preheader: 'A few answers and your plan is built.',
      eyebrow: 'Finish signing up',
      heading: heading[i],
      paragraphs: [
        'Your email is confirmed, but you have not finished your profile yet. It takes about a minute: you tell us a bit about you and the app builds your personalized plan.',
        'Open the app, answer the quick questions and you are ready for your first workout.',
        ...(step === 3 ? ['This is our last reminder. Your account stays here whenever you want to come back.'] : []),
      ],
      cta: { label: 'Finish my profile', url: APP_URL },
    }
    : {
      subject: subject[i],
      preheader: 'Poucas respostas e o seu plano fica pronto.',
      eyebrow: 'Conclua seu cadastro',
      heading: heading[i],
      paragraphs: [
        'Seu e-mail está confirmado, mas você ainda não terminou o seu perfil. Leva cerca de 1 minuto: você conta um pouco sobre você e o app monta o seu plano personalizado.',
        'Abra o app, responda às perguntas rápidas e pronto, você já pode fazer o primeiro treino.',
        ...(step === 3 ? ['Este é o nosso último lembrete. Sua conta continua aqui para quando você quiser voltar.'] : []),
      ],
      cta: { label: 'Concluir meu perfil', url: APP_URL },
    });
}

// Pesquisa de inatividade: passou das 4 semanas do convite pra voltar, então
// pergunta o motivo. Cada opção é um link que já registra a resposta
// (`linkFor`, ver inactivity.ts). 'absent' = sumiu do app; 'idle' = continua
// entrando, mas não treina.
export function inactivityEmail(
  lang: Lang,
  pick: Pick<WhyEmail, 'segment' | 'days' | 'neverTrained'>,
  linkFor: (reason: InactivityReason) => string,
  name?: string,
): EmailContent {
  return greet(lang, name, inactivityBase(lang, pick, linkFor));
}

function inactivityBase(
  lang: Lang,
  pick: Pick<WhyEmail, 'segment' | 'days' | 'neverTrained'>,
  linkFor: (reason: InactivityReason) => string,
): EmailContent {
  const choices = INACTIVITY_REASONS.map((reason) => ({ label: reasonLabel(lang, reason), url: linkFor(reason) }));
  const en = lang === 'en';
  const ask = en
    ? 'We really want to make the app better for you, and your answer helps a lot. What got in the way? One tap is enough, no judgment:'
    : 'A gente quer deixar o app cada vez melhor pra você, e a sua resposta ajuda muito. O que atrapalhou? Um toque já basta, sem julgamentos:';
  const cta = { label: en ? 'Open the app' : 'Abrir o app', url: `${APP_URL}#treino` };
  const footnote = en
    ? 'Your plan and your history are still saved, whenever you want to come back.'
    : 'Seu plano e seu histórico continuam guardados, pra quando você quiser voltar.';

  if (pick.segment === 'idle') {
    const lead = pick.neverTrained
      ? (en
        ? 'You have opened EAFIT recently, but have not logged a workout yet.'
        : 'Você abriu o EAFIT recentemente, mas ainda não registrou nenhum treino.')
      : (en
        ? `You have opened EAFIT recently, but it has been ${pick.days} days since your last workout.`
        : `Você abriu o EAFIT recentemente, mas já são ${pick.days} dias desde o seu último treino.`);
    return {
      subject: en ? 'What is keeping you from training?' : 'O que está travando o seu treino?',
      preheader: en ? 'Tell us in one tap.' : 'Conte pra gente em um toque.',
      eyebrow: en ? 'Quick question' : 'Pergunta rápida',
      heading: en ? 'What is keeping you from training?' : 'O que está travando o seu treino?',
      paragraphs: [lead, ask],
      choices,
      cta,
      footnote,
    };
  }
  return {
    subject: en ? 'What made you stop?' : 'O que fez você parar?',
    preheader: en ? 'Tell us in one tap.' : 'Conte pra gente em um toque.',
    eyebrow: en ? 'Quick question' : 'Pergunta rápida',
    heading: en ? 'It has been a while' : 'Faz tempo que você não aparece',
    paragraphs: [
      pick.neverTrained
        ? (en
          ? 'You created your EAFIT account, but have not come back to do your first workout.'
          : 'Você criou sua conta no EAFIT, mas não voltou pra fazer o primeiro treino.')
        : (en
          ? `It has been ${pick.days} days since your last workout, and you have not opened EAFIT in a while.`
          : `Já são ${pick.days} dias desde o seu último treino, e faz um tempo que você não abre o EAFIT.`),
      ask,
    ],
    choices,
    cta,
    footnote,
  };
}

// Comunicado escrito pelo admin: título e mensagem saem como foram digitados
// (cada linha vira um parágrafo); só a moldura acompanha o idioma da conta.
export function broadcastEmail(lang: Lang, title: string, message: string, name?: string): EmailContent {
  const paragraphs = message.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return greet(lang, name, {
    subject: title,
    preheader: paragraphs[0],
    eyebrow: lang === 'en' ? 'News from EAFIT' : 'Novidades do EAFIT',
    heading: title,
    paragraphs,
    cta: { label: lang === 'en' ? 'Open the app' : 'Abrir o app', url: APP_URL },
  });
}

// Resposta da equipe a um feedback que a própria pessoa mandou pelo app.
export function feedbackReplyEmail(lang: Lang, reply: string, name?: string): EmailContent {
  const paragraphs = reply.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return greet(lang, name, lang === 'en'
    ? {
      subject: 'We replied to your feedback',
      preheader: paragraphs[0],
      eyebrow: 'Feedback',
      heading: 'We replied to your feedback',
      paragraphs: ['Thank you for taking the time to write to us, it really matters. Here is our reply:', ...paragraphs],
      cta: { label: 'Open the app', url: `${APP_URL}#perfil` },
      footnote: 'To continue the conversation, just reply to this email.',
    }
    : {
      subject: 'Respondemos o seu feedback',
      preheader: paragraphs[0],
      eyebrow: 'Feedback',
      heading: 'Respondemos o seu feedback',
      paragraphs: ['Obrigado por tirar um tempo pra escrever pra gente, isso faz diferença. Segue a nossa resposta:', ...paragraphs],
      cta: { label: 'Abrir o app', url: `${APP_URL}#perfil` },
      footnote: 'Para continuar a conversa, é só responder a este e-mail.',
    });
}

// Boas-vindas só pra conta recém-criada e uma vez só: a função é chamada pelo
// app, então conta antiga (ou chamada repetida) não recebe nada. Com
// confirmação de e-mail ligada, o prazo conta da confirmação (quem confirma
// dias depois do cadastro ainda recebe).
const WELCOME_WINDOW_MS = 24 * 60 * 60 * 1000;

export function shouldSendWelcome(
  user: { created_at?: string | null; email_confirmed_at?: string | null; app_metadata?: unknown },
  now: Date = new Date(),
): boolean {
  if ((user.app_metadata as { welcome_email_at?: unknown } | null | undefined)?.welcome_email_at) return false;
  const since = [user.created_at, user.email_confirmed_at]
    .map((d) => (d ? new Date(d).getTime() : NaN))
    .filter(Number.isFinite);
  if (!since.length) return false;
  return now.getTime() - Math.max(...since) <= WELCOME_WINDOW_MS;
}

// Vai para o endereço ANTIGO quando o painel troca o e-mail de login. O novo
// aparece escondido: basta para a pessoa reconhecer (ou não).
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@');
  return `${user.slice(0, 2)}***@${domain}`;
}

export function emailChangedEmail(lang: Lang, newEmail: string, name?: string): EmailContent {
  const masked = maskEmail(newEmail);
  return greet(lang, name, lang === 'en'
    ? {
      subject: 'The email on your EAFIT account was changed',
      preheader: 'Your sign-in email was changed.',
      eyebrow: 'Account',
      heading: 'Your sign-in email was changed',
      paragraphs: [
        `Our team changed the sign-in email of your EAFIT account to ${masked}. From now on, use the new address to sign in.`,
      ],
      footnote: 'Did you not ask for this? Reply to this email as soon as possible and we will help.',
      reason: 'You are receiving this email because this address was on an EAFIT account.',
    }
    : {
      subject: 'O e-mail da sua conta no EAFIT mudou',
      preheader: 'Seu e-mail de entrada foi alterado.',
      eyebrow: 'Conta',
      heading: 'Seu e-mail de entrada mudou',
      paragraphs: [
        `Nossa equipe alterou o e-mail de entrada da sua conta no EAFIT para ${masked}. A partir de agora, entre com o novo endereço.`,
      ],
      footnote: 'Não foi você que pediu? Responda a este e-mail o quanto antes que a gente te ajuda.',
      reason: 'Você está recebendo este e-mail porque este endereço estava em uma conta do EAFIT.',
    });
}
