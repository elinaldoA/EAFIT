// Caixa de comentários e respostas prontas. (parte de lib/marketing.js, que reexporta tudo).
import { db } from '../supabase';
import { invoke } from './common';

// ---------- comentários ----------

export async function fetchComments({ filter = 'open', platform = '' } = {}) {
  let q = db.from('marketing_comments')
    .select('id, account_id, external_id, post_permalink, post_caption, author, text, commented_at, hidden, answered, reply_text, replied_at, auto_state, auto_reason, marketing_accounts!inner(platform, name, username)')
    .order('commented_at', { ascending: false, nullsFirst: false })
    .limit(200);
  if (filter === 'open') q = q.eq('answered', false).eq('hidden', false);
  if (filter === 'hidden') q = q.eq('hidden', true);
  if (platform) q = q.eq('marketing_accounts.platform', platform);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(c => ({ ...c, account: c.marketing_accounts }));
}

// "@bia" → "bia"; "Ana Souza" → "Ana".
export function firstName(author) {
  const s = String(author || '').replace(/^@/, '').trim();
  return s.split(/\s+/)[0] || '';
}

export function fillReply(template, author) {
  const name = firstName(author);
  return template.replace(/,?\s*\{nome\}/g, m => (name ? m.replace('{nome}', name) : '')).replace(/^\s*[!,]\s*/, '').trim();
}

export function syncComments() {
  return invoke('marketing', { action: 'sync' });
}

export function replyComment(commentId, text) {
  return invoke('marketing', { action: 'reply', commentId, text });
}

export function hideComment(commentId, hidden) {
  return invoke('marketing', { action: 'hide', commentId, hidden });
}

// ---------- resposta automática ----------

export async function fetchAutoReply() {
  const [config, rules] = await Promise.all([
    db.from('marketing_auto_reply').select('enabled').maybeSingle(),
    db.from('marketing_reply_rules').select('id, name, keywords, replies, active').order('position'),
  ]);
  if (config.error) throw config.error;
  if (rules.error) throw rules.error;
  return { enabled: !!config.data?.enabled, rules: rules.data || [] };
}

// `.select()` revela a RLS: sem a área Marketing o update não dá erro, só não grava.
async function mustUpdate(query) {
  const { data, error } = await query.select();
  if (error) throw error;
  if (!data?.length) throw new Error('Seu perfil não pode alterar a resposta automática.');
}

export function setAutoReplyEnabled(enabled) {
  return mustUpdate(db.from('marketing_auto_reply').update({ enabled }).eq('id', true));
}

export function saveReplyRule(id, { keywords, replies, active }) {
  return mustUpdate(db.from('marketing_reply_rules').update({ keywords, replies, active }).eq('id', id));
}
