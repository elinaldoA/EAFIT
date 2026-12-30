import { createClient } from '@supabase/supabase-js';

// Troca o código de um link de e-mail pela sessão num cliente à parte, que não
// grava nada no aparelho: dá para ver de quem é a conta antes de sair da atual.
export async function verifyLinkApart(link) {
  const client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'eafit-link-check' },
  });
  const { data, error } = await client.auth.verifyOtp(link);
  return {
    error,
    session: data?.session || null,
    // Recusado: encerra no servidor só a sessão que o link abriu.
    discard: () => client.auth.signOut({ scope: 'local' }).catch(() => {}),
  };
}
