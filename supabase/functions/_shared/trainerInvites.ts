// Convites de aluno gerados pela importação por planilha (Modo Personal). O
// banco (migration 20270424030000_trainer_import_invites.sql) decide quem pode
// receber e guarda a fila; aqui ficam o texto do e-mail, a janela de envio, a
// higiene do nome e a rodada de envio, em módulo puro para testar sem rede.
//
// A higiene do nome espelha trainer_invite_clean_name (SQL) e o front: os casos
// de paridade estão em trainerInviteCases.json.
import { APP_URL, type EmailContent } from './emailLayout.ts';
import type { Lang } from './lang.ts';
import { signedUserToken, verifyUserToken } from './emailPrefs.ts';

// Teto de convites enviados por dia (o Gmail corta em ~500 por dia somando
// todos os e-mails do EAFIT; este teto deixa folga para os demais).
export const INVITE_DAILY_SEND_CAP = 50;
// Por rodada do cron (a cada 10 min). Enviados um a um.
export const INVITE_BATCH = 10;
// Passado esse tempo desde o início da requisição, nenhum envio novo começa e o
// resto volta à fila. A função tem ~150 s: 45 s de orçamento, mais no pior caso um
// último envio travado (10 s de conexão, 10 s de saudação, 45 s de socket).
export const INVITE_ROUND_BUDGET_MS = 45_000;
// Canal do encarregado (LGPD, art. 41). Provisório: o mesmo contato do EAFIT.
export const INVITE_PRIVACY_CONTACT = 'contato.eafit@gmail.com';
// Só envia em horário comercial de Brasília.
export const INVITE_FIRST_HOUR = 8;
export const INVITE_LAST_HOUR = 20; // exclusivo

export function inviteSendWindowOpen(hour: number): boolean {
  return hour >= INVITE_FIRST_HOUR && hour < INVITE_LAST_HOUR;
}

// Mesma regra de trainer_invite_clean_name (SQL) e do front: primeiros 200
// caracteres, NFC, só letra, marca de acento, espaço, apóstrofo e hífen (sem
// dígitos), pontas aparadas, corte em 40 e apara de novo. Cortes por caractere,
// não por unidade UTF-16, como o left() do banco.
const NAME_MAX = 40;
const firstChars = (s: string, n: number) => Array.from(s).slice(0, n).join('');
const trimName = (s: string) => s.replace(/^[ '’-]+|[ '’-]+$/g, '');

export function sanitizeInviteName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = firstChars(raw, 200)
    .normalize('NFC')
    .replace(/[^\p{L}\p{M} '’-]/gu, ' ')
    .replace(/ +/g, ' ');
  return trimName(firstChars(trimName(s), NAME_MAX));
}

const firstWord = (s: string) => s.split(' ')[0] || '';

export type InviteInput = {
  lang: Lang;
  // Nome do pedido de personal aprovado; vazio/null = "Seu personal".
  trainerName: string | null;
  studentName: string | null;
  code: string;
  unsubscribeUrl: string;
};

// Texto do convite: assunto fixo (sem nome), sem dado de saúde, sem dado do aluno
// além do primeiro nome que o próprio personal informou, deixando claro quem
// convida, que o vínculo depende da autorização do aluno, como não receber mais e
// o aviso de transparência (LGPD, art. 9º).
export function trainerInviteEmail(i: InviteInput): EmailContent {
  const en = i.lang === 'en';
  const name = sanitizeInviteName(i.trainerName);
  const trainer = name || (en ? 'Your trainer' : 'Seu personal');
  const first = firstWord(sanitizeInviteName(i.studentName));
  const link = `${APP_URL}?personal=${encodeURIComponent(i.code)}`;
  const privacy = `${APP_URL}legal/privacidade.html`;
  const hello = first ? (en ? `Hi ${first}!` : `Oi, ${first}!`) : null;
  const content: EmailContent = en
    ? {
      subject: 'Your training invitation on EAFIT App',
      preheader: 'Open the invite to connect, only if you want to.',
      eyebrow: 'Invitation',
      heading: 'You have a training invitation',
      paragraphs: [
        name
          ? `${name} is a personal trainer and invited you to follow your workouts through EAFIT App.`
          : 'Your trainer invited you to follow your workouts through EAFIT App.',
        'When you create your account (or sign in) from the button below, the app asks whether you authorize the connection. Nothing is shared with them without your approval, and you can end the connection whenever you want.',
        'Do not know this person? Use "Stop receiving these emails" at the bottom and choose "I do not know this trainer". Not interested? Just ignore this email.',
      ],
      cta: { label: 'Open the invitation', url: link },
      footnote: `This invitation was sent by EAFIT App (eafit.com.br) at the request of ${trainer}, who provided your email address; both are responsible for the data used in it. Purpose: to invite you to train with them, based on legitimate interest (Brazilian data protection law, LGPD, art. 7, IX). Your email address is deleted after this message and your name is kept until the invitation expires, in 30 days. Only an encoded mark of the address remains, so the invitation is not repeated and your request not to receive it is respected. To stop receiving personal trainer invitations, or to tell us you do not know this person, use the link at the bottom of this email. Questions about your data (data protection officer): ${INVITE_PRIVACY_CONTACT}. Privacy Policy: ${privacy}`,
      reason: `You received this email because ${trainer} provided your address to invite you to EAFIT.`,
      unsubscribeUrl: i.unsubscribeUrl,
    }
    : {
      subject: 'Seu convite de treino no EAFIT App',
      preheader: 'Abra o convite para se conectar, só se quiser.',
      eyebrow: 'Convite',
      heading: 'Você recebeu um convite de treino',
      paragraphs: [
        name
          ? `${name} é personal trainer e convidou você para acompanhar seus treinos pelo EAFIT App.`
          : 'Seu personal convidou você para acompanhar seus treinos pelo EAFIT App.',
        'Ao criar a conta (ou entrar) pelo botão abaixo, o app pergunta se você autoriza o vínculo. Nada é compartilhado com ele sem a sua autorização, e você pode encerrar o vínculo quando quiser.',
        'Não conhece essa pessoa? Use "Parar de receber estes e-mails", no fim, e escolha "Não conheço este personal". Sem interesse? É só ignorar este e-mail.',
      ],
      cta: { label: 'Abrir o convite', url: link },
      footnote: `Este convite foi enviado pelo EAFIT App (eafit.com.br) a pedido de ${trainer}, que informou o seu e-mail; os dois são responsáveis pelos dados usados nele. Finalidade: convidar você para treinar com essa pessoa, com base no legítimo interesse (LGPD, art. 7º, IX). O seu e-mail é apagado depois deste envio e o seu nome fica guardado até o convite vencer, em 30 dias. Fica só uma marca codificada do endereço, para não repetir o convite e respeitar o seu pedido de não receber. Para não receber mais convites de personais, ou para avisar que não conhece essa pessoa, use o link no fim deste e-mail. Dúvidas sobre os seus dados (canal do encarregado): ${INVITE_PRIVACY_CONTACT}. Política de Privacidade: ${privacy}`,
      reason: `Você recebeu este e-mail porque ${trainer} informou o seu endereço para convidar você ao EAFIT.`,
      unsubscribeUrl: i.unsubscribeUrl,
    };
  return hello ? { ...content, paragraphs: [hello, ...content.paragraphs] } : content;
}

// Descadastro: o código assina o hash do e-mail (não há conta) e o personal que
// enviou, para a denúncia ir para a pessoa certa. O `purpose` próprio impede usar
// este código em outros links assinados. A chave é o segredo INVITE_OPTOUT_SECRET.
const OPTOUT_PURPOSE = 'trainer-invite-optout';
const OPTOUT_PAYLOAD = /^([0-9a-f]{64})~([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export function inviteOptoutToken(emailHash: string, trainerId: string, secret: string): Promise<string> {
  return signedUserToken(OPTOUT_PURPOSE, `${emailHash}~${trainerId}`, secret);
}

export async function verifyInviteOptoutToken(token: unknown, secret: string): Promise<{ hash: string; trainerId: string } | null> {
  const payload = await verifyUserToken(OPTOUT_PURPOSE, token, secret);
  const m = payload?.match(OPTOUT_PAYLOAD);
  return m ? { hash: m[1], trainerId: m[2] } : null;
}

export function inviteOptoutLinks(token: string, supabaseUrl: string): { page: string; oneClick: string } {
  const t = encodeURIComponent(token);
  return {
    page: `${APP_URL}?convite-descadastro=${t}`,
    oneClick: `${supabaseUrl}/functions/v1/trainer-invite-optout?t=${t}`,
  };
}

// Lê o corpo de uma requisição pública sem passar de `max` bytes; null se passar.
export async function readLimitedBody(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') || 0) > max) return null;
  if (!req.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of req.body) {
    size += chunk.byteLength;
    if (size > max) return null;
    chunks.push(chunk);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

// --- Rodada de envio --------------------------------------------------------
export type SendFailure = { code?: string; command?: string; responseCode?: number };
export type FinishResult = 'sent' | 'retry' | 'failed' | 'release';

// O que fazer com um envio que deu erro. `stop` interrompe a rodada (o problema
// não é deste destinatário).
//   * release: só quando é certo que nada saiu (login ou DNS);
//   * failed: o destinatário foi recusado de vez (5xx no RCPT TO);
//   * retry: só com recusa explícita do servidor (4xx, ou 5xx fora do RCPT TO);
//   * sent: resultado desconhecido. No nodemailer, ETIMEDOUT, ECONNECTION e
//     ESOCKET vêm com command 'CONN' mesmo DEPOIS de a mensagem ser transmitida,
//     então não dá para repetir sem arriscar e-mail em dobro.
export function inviteFailure(f: SendFailure): { result: FinishResult; stop: boolean } {
  if (f.code === 'EAUTH' || f.code === 'EDNS') return { result: 'release', stop: true };
  const status = f.responseCode ?? 0;
  if (status >= 500 && status < 600 && f.command === 'RCPT TO') return { result: 'failed', stop: false };
  if (status >= 400 && status < 600) return { result: 'retry', stop: true };
  return { result: 'sent', stop: true };
}

export type RoundDeps<T> = {
  // null = saiu.
  send: (item: T) => Promise<SendFailure | null>;
  // Chamada logo após cada convite, nunca só no fim.
  finish: (id: string, result: FinishResult) => Promise<void>;
  sleep?: (ms: number) => Promise<unknown>;
  now?: () => number;
  // Início da requisição: o tempo gasto antes da rodada também conta.
  startedAt?: number;
};

// Um convite por vez, na ordem da reserva. O suprimido não envia nada, mas espera
// um tempo parecido com o de um envio, e a conclusão dele fica retida até o
// próximo envio real dar certo ou a rodada terminar sem parar; se ela parar, volta
// à fila com os demais. Assim o personal não percebe a diferença pelo andamento da
// lista, nem quando o e-mail está fora do ar.
export async function runInviteRound<T extends { iv_id: string; iv_suppressed: boolean }>(
  items: T[],
  { send, finish, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, startedAt }: RoundDeps<T>,
): Promise<{ sent: number; failed: number; released: number }> {
  const count = { sent: 0, failed: 0, released: 0 };
  const start = startedAt ?? now();
  const held: string[] = []; // suprimidos esperando o resultado da rodada
  let stopped = false;
  const conclude = async (id: string, result: FinishResult) => {
    await finish(id, result);
    if (result === 'sent') count.sent++;
    else if (result === 'release') count.released++;
    else count.failed++;
  };
  const flush = async (result: FinishResult) => {
    for (const id of held.splice(0)) await conclude(id, result);
  };
  for (const item of items) {
    stopped ||= now() - start >= INVITE_ROUND_BUDGET_MS;
    if (stopped) {
      await flush('release');
      await conclude(item.iv_id, 'release');
    } else if (item.iv_suppressed) {
      await sleep(700 + Math.random() * 1000);
      held.push(item.iv_id);
    } else {
      const failure = await send(item).catch((): SendFailure => ({}));
      if (failure) {
        const { result, stop } = inviteFailure(failure);
        stopped = stop;
        await conclude(item.iv_id, result);
        if (stop) await flush('release');
      } else {
        await conclude(item.iv_id, 'sent');
        await flush('sent');
      }
    }
  }
  await flush('sent'); // se a rodada parou, já não há retidos
  return count;
}
