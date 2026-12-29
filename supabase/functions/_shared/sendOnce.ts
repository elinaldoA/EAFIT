// Envio único por pessoa: reserva em public.send_claims antes de mandar. Se a
// rotina rodar de novo (ou duas vezes ao mesmo tempo), quem já tem reserva fica
// de fora; se o envio falhar, a reserva sai para a próxima tentativa.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

// 'taken': outra execução já mandou (ou está mandando) para essa pessoa.
export type OnceResult = 'sent' | 'failed' | 'taken';

export async function sendOnce(
  db: SupabaseClient,
  key: string,
  userId: string,
  send: () => Promise<boolean>,
): Promise<OnceResult> {
  const { error } = await db.from('send_claims').insert({ key, user_id: userId });
  if (error) {
    if (error.code === '23505') return 'taken';
    // Sem como reservar, não manda: melhor atrasar do que repetir.
    console.error('send_claims insert error:', error.message);
    return 'failed';
  }
  let sent = false;
  try {
    sent = await send();
  } finally {
    if (!sent) {
      const { error: releaseErr } = await db.from('send_claims').delete().eq('key', key).eq('user_id', userId);
      if (releaseErr) console.error('send_claims delete error:', releaseErr.message);
    }
  }
  return sent ? 'sent' : 'failed';
}
