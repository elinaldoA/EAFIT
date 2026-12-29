import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { fetchAll, fetchAllIn } from './paginate.ts';

export type Subscription = { user_id: string; endpoint: string; p256dh: string; auth: string };

// Aparelhos inscritos das contas dadas (null = de todo mundo), sem o corte de linhas.
export function loadSubscriptions(db: SupabaseClient, userIds: string[] | null) {
  const select = () => db.from('push_subscriptions').select('user_id, endpoint, p256dh, auth');
  if (userIds === null) return fetchAll<Subscription>((from, to) => select().order('id').range(from, to));
  return fetchAllIn<Subscription, string>([...new Set(userIds)], (ids, from, to) =>
    select().in('user_id', ids).order('id').range(from, to));
}
