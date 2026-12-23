// Convites de aluno gerados pela importação por planilha (Modo Personal). O
// banco (migration 20270424010000_trainer_import_invites.sql) decide quem pode
// receber e guarda a fila; aqui ficam o texto do e-mail, a janela de envio e a
// higiene do nome, em módulo puro para testar sem rede.
//
// A higiene do nome espelha trainer_invite_clean_name (SQL) e o front: os casos
// de paridade estão em trainerInviteCases.json.
import { APP_URL, type EmailContent } from './emailLayout.ts';
import type { Lang } from './lang.ts';
import { signedUserToken, verifyUserToken } from './emailPrefs.ts';

// Teto de convites enviados por dia (o Gmail corta em ~500 por dia somando
// todos os e-mails do EAFIT; este teto deixa folga para os demais).
export const INVITE_DAILY_SEND_CAP = 150;
// Por rodada do cron (a cada 10 min).
export const INVITE_BATCH = 30;
// Só envia em horário comercial de Brasília.
export const INVITE_FIRST_HOUR = 8;
export const INVITE_LAST_HOUR = 20; // exclusivo

export function inviteSendWindowOpen(hour: number): boolean {
  return hour >= INVITE_FIRST_HOUR && hour < INVITE_LAST_HOUR;
}

// Mesma regra de trainer_invite_clean_name.
export function sanitizeInviteName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw
    .slice(0, 200)
    .replace(/[\u0000-\u001f\u007f-\u009f]|\./g, ' ')
    .replace(/[<>"`\\{}|=@;:/[\]()$%&*#!?~^+]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-' ]+/, '');
  return s.slice(0, 60).trim();
}

const firstWord = (s: string) => s.split(' ')[0] || '';

export type InviteInput = {
  lang: Lang;
  trainerName: string;
  studentName: string | null;
  code: string;
  unsubscribeUrl: string;
};

// Texto do convite: sem dado de saúde, sem dado do aluno além do primeiro nome
// que o próprio personal informou, deixando claro quem convida, que o vínculo
// depende da autorização do aluno e como não receber mais.
export function trainerInviteEmail(i: InviteInput): EmailContent {
  const trainer = sanitizeInviteName(i.trainerName) || (i.lang === 'en' ? 'A personal trainer' : 'Um personal');
  const first = firstWord(sanitizeInviteName(i.studentName));
  const link = `${APP_URL}?personal=${encodeURIComponent(i.code)}`;
  const en = i.lang === 'en';
  const hello = first ? (en ? `Hi ${first}!` : `Oi, ${first}!`) : null;
  const content: EmailContent = en
    ? {
      subject: `${trainer} invited you to EAFIT App`,
      preheader: 'Open the invite to connect, only if you want to.',
      eyebrow: 'Invitation',
      heading: 'You have a training invitation',
      paragraphs: [
        `${trainer} is a personal trainer and invited you to follow your workouts through EAFIT App.`,
        'When you create your account (or sign in) from the button below, the app asks whether you authorize the connection. Nothing is shared with them without your approval, and you can end the connection whenever you want.',
        'Do not know this person, or not interested? Just ignore this email.',
      ],
      cta: { label: 'Open the invitation', url: link },
      footnote: `${trainer} provided your email address to send this invitation. To stop receiving personal trainer invitations through EAFIT, use the link at the bottom of this email.`,
      reason: `You received this email because ${trainer} provided your address to invite you to EAFIT.`,
      unsubscribeUrl: i.unsubscribeUrl,
    }
    : {
      subject: `${trainer} convidou você para o EAFIT App`,
      preheader: 'Abra o convite para se conectar, só se quiser.',
      eyebrow: 'Convite',
      heading: 'Você recebeu um convite de treino',
      paragraphs: [
        `${trainer} é personal trainer e convidou você para acompanhar seus treinos pelo EAFIT App.`,
        'Ao criar a conta (ou entrar) pelo botão abaixo, o app pergunta se você autoriza o vínculo. Nada é compartilhado com ele sem a sua autorização, e você pode encerrar o vínculo quando quiser.',
        'Não conhece essa pessoa ou não tem interesse? É só ignorar este e-mail.',
      ],
      cta: { label: 'Abrir o convite', url: link },
      footnote: `${trainer} informou o seu e-mail para enviar este convite. Para não receber mais convites de personais pelo EAFIT, use o link no fim deste e-mail.`,
      reason: `Você recebeu este e-mail porque ${trainer} informou o seu endereço para convidar você ao EAFIT.`,
      unsubscribeUrl: i.unsubscribeUrl,
    };
  return hello ? { ...content, paragraphs: [hello, ...content.paragraphs] } : content;
}

// Descadastro: o código assina o hash do e-mail (não há conta). O `purpose`
// próprio impede usar este código em outros links assinados.
const OPTOUT_PURPOSE = 'trainer-invite-optout';

export function inviteOptoutToken(emailHash: string, secret: string): Promise<string> {
  return signedUserToken(OPTOUT_PURPOSE, emailHash, secret);
}

export async function verifyInviteOptoutToken(token: unknown, secret: string): Promise<string | null> {
  const hash = await verifyUserToken(OPTOUT_PURPOSE, token, secret);
  return hash && /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

export function inviteOptoutLinks(token: string, supabaseUrl: string): { page: string; oneClick: string } {
  const t = encodeURIComponent(token);
  return {
    page: `${APP_URL}?convite-descadastro=${t}`,
    oneClick: `${supabaseUrl}/functions/v1/trainer-invite-optout?t=${t}`,
  };
}
