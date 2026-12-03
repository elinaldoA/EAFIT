import { db } from './supabase';

// Quando a função recusa (403, 400...), o supabase-js só diz "non-2xx status
// code"; o motivo de verdade vem no corpo da resposta.
export async function invokeFunction(name, options) {
  const result = await db.functions.invoke(name, options);
  if (!result.error) return result;
  try {
    const body = await result.error.context?.json?.();
    if (body?.error) return { ...result, error: new Error(body.error) };
  } catch { /* resposta sem JSON: fica o erro original */ }
  return result;
}
