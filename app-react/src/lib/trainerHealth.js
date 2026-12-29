import { db } from './supabase';

// Compartilhamento dos dados de saúde (lesões, restrições, medicamentos e
// PAR-Q) com o personal: autorização à parte, que só o aluno liga.
// null = o aluno ainda não respondeu.
export async function fetchShareHealth() {
  const { data, error } = await db.rpc('my_share_health');
  if (error) throw error;
  return data ?? null;
}

export async function setShareHealth(share) {
  const { error } = await db.rpc('set_share_health', { p_share: !!share });
  if (error) throw error;
}
