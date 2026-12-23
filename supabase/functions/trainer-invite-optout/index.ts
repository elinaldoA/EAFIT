// Descadastro dos convites de personal (importação de alunos). Roda sem login
// (Verify JWT desligado; deploy com --no-verify-jwt): quem autoriza é o código
// assinado que vai no e-mail (hash do endereço + HMAC, _shared/trainerInvites.ts).
// Grava o hash na lista de bloqueio global: nenhum personal consegue mais gerar
// convite para esse endereço.
//
// Chamado de dois jeitos, como email-unsubscribe:
//   * pelo app, ao abrir o link do rodapé (?convite-descadastro=): POST com
//     { token, reason } no corpo; reason 'unknown' = "não conheço esse personal",
//     que conta como denúncia contra quem importou;
//   * pelo botão de descadastro do cliente de e-mail (POST com ?t= na URL,
//     cabeçalho List-Unsubscribe-Post). Um GET leva ao app, que pede confirmação
//     (evita que o antivírus do e-mail descadastre ao "abrir" o link).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeadersFor } from '../_shared/cors.ts';
import { APP_URL } from '../_shared/emailLayout.ts';
import { verifyInviteOptoutToken } from '../_shared/trainerInvites.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const fromUrl = new URL(req.url).searchParams.get('t');
  if (req.method === 'GET') {
    return Response.redirect(`${APP_URL}?convite-descadastro=${encodeURIComponent(fromUrl || '')}`, 302);
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let token: unknown = fromUrl;
  let reason = 'optout';
  try {
    const body = await req.json();
    token ??= body?.token;
    if (body?.reason === 'unknown') reason = 'unknown';
  } catch { /* sem corpo JSON (botão do cliente de e-mail): vale o ?t= */ }

  const hash = await verifyInviteOptoutToken(token, SERVICE_ROLE_KEY);
  if (!hash) return json({ error: 'Link inválido.' }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { error } = await admin.rpc('ops_trainer_invite_optout', { p_hash: hash, p_reason: reason });
  if (error) {
    console.error('trainer-invite-optout error:', error.message);
    return json({ error: 'Não foi possível concluir agora.' }, 500);
  }
  await admin.from('email_log').insert({ kind: 'descadastro-convite', status: 'unsubscribed' });
  return json({ ok: true });
});
