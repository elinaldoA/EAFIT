// Descadastros abertos (sem login): só o código assinado autoriza.
import { assertEquals } from 'jsr:@std/assert@1';
import { ENV, handlerTest, loadHandler, on, reply, runHandler, type Call } from './handlerHarness.ts';
import { unsubscribeToken } from './emailPrefs.ts';
import { inviteOptoutToken } from './trainerInvites.ts';

const USER = '00000000-0000-0000-0000-00000000000b';
const HASH = 'a'.repeat(64);

ENV.INVITE_OPTOUT_SECRET = 'segredo-dos-convites';
const email = await loadHandler(() => import('../email-unsubscribe/index.ts'));
const invite = await loadHandler(() => import('../trainer-invite-optout/index.ts'));

const respond = ({ userStatus = 200, changed = true } = {}) => (c: Call) => {
  if (c.path.startsWith('/auth/v1/admin/users/')) return reply(userStatus === 200 ? { id: USER } : { msg: 'x' }, userStatus);
  if (c.path === '/rest/v1/rpc/ops_trainer_invite_optout') return reply(changed);
  return reply([]);
};

const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET');

handlerTest('email-unsubscribe: código forjado não muda nada', async () => {
  const good = await unsubscribeToken(USER, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const other = good.replace(USER, USER.replace(/b$/, 'c'));
  for (const token of [other, `${USER}.abc`, '', 7, undefined]) {
    const r = await runHandler(email, { token }, respond());
    assertEquals(r.status, 400, String(token));
    assertEquals(writes(r.calls), []);
  }
});

handlerTest('email-unsubscribe: código válido desliga só o e-mail da própria conta', async () => {
  const token = await unsubscribeToken(USER, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const r = await runHandler(email, { token }, respond());
  assertEquals(r.status, 200);
  const [update] = on(r.calls, 'PUT', `/auth/v1/admin/users/${USER}`);
  assertEquals(update.body, { user_metadata: { notifyEmail: false } });
});

handlerTest('email-unsubscribe: falha ao gravar não diz que deu certo', async () => {
  const token = await unsubscribeToken(USER, ENV.SUPABASE_SERVICE_ROLE_KEY);
  const r = await runHandler(email, { token }, respond({ userStatus: 422 }));
  assertEquals(r.status, 500);
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log'), []);
});

handlerTest('trainer-invite-optout: código de outro link não vale', async () => {
  const wrong = await unsubscribeToken(USER, ENV.INVITE_OPTOUT_SECRET);
  const r = await runHandler(invite, { token: wrong }, respond());
  assertEquals(r.status, 400);
  assertEquals(writes(r.calls), []);
});

handlerTest('trainer-invite-optout: grava o bloqueio e a denúncia vai para quem convidou', async () => {
  const token = await inviteOptoutToken(HASH, USER, ENV.INVITE_OPTOUT_SECRET);
  const r = await runHandler(invite, { token, reason: 'unknown' }, respond());
  assertEquals(r.status, 200);
  const [call] = on(r.calls, 'POST', '/rest/v1/rpc/ops_trainer_invite_optout');
  assertEquals(call.body, { p_hash: HASH, p_reason: 'unknown', p_trainer: USER });
  assertEquals(on(r.calls, 'POST', '/rest/v1/email_log').length, 1);
});

handlerTest('trainer-invite-optout: repetir o link não registra de novo, e corpo gigante é recusado', async () => {
  const token = await inviteOptoutToken(HASH, USER, ENV.INVITE_OPTOUT_SECRET);
  const again = await runHandler(invite, { token }, respond({ changed: false }));
  assertEquals(again.status, 200);
  assertEquals(on(again.calls, 'POST', '/rest/v1/email_log'), []);

  const big = await runHandler(invite, { token, lixo: 'a'.repeat(5000) }, respond());
  assertEquals(big.status, 413);
  assertEquals(writes(big.calls), []);
});
