import { db } from './supabase';

// Pré-cadastro do EAFIT Walk (public.walk_waitlist, ver
// supabase/migrations/20270409010000_walk_waitlist.sql). Quem já tem conta entra
// com o e-mail da própria conta; o site grava a mesma tabela (landing/assets/site.js).

// A pessoa logada já está na lista? Erro de rede conta como "não sei" (null).
export async function inWalkWaitlist() {
  try {
    const { data, error } = await db.rpc('in_walk_waitlist');
    if (error) return null;
    return data === true;
  } catch {
    return null;
  }
}

export async function joinWalkWaitlist() {
  const { error } = await db.rpc('join_walk_waitlist', { p_source: 'app' });
  if (error) throw error;
}
