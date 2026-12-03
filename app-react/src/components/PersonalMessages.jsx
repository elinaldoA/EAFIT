import { useEffect, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { fetchMyMessages, markMessagesRead, unreadCount } from '../lib/trainerMessages';

import { t } from '../lib/i18n';
// Faixa no topo do Treino com os recados novos do personal. Sem recado novo,
// não aparece (o histórico fica em Perfil → Meu personal).
export default function PersonalMessages() {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    fetchMyMessages(5)
      .then(rows => { if (active) setMessages(rows.filter(m => !m.read)); })
      .catch(() => { /* sem personal / migration pendente: simplesmente não mostra */ });
    return () => { active = false; };
  }, [userId]);

  if (!messages.length) return null;

  // Recado longo empurrava o treino de hoje para fora da primeira tela.
  const shown = messages.slice(0, 3);
  const long = shown.some(m => m.body.length > 110 || m.body.split('\n').length > 3);

  async function handleRead() {
    setMessages([]);
    try { await markMessagesRead(); } catch (err) { console.error('markMessagesRead:', err); }
  }

  return (
    <div className="personal-msg" role="status">
      <div className="personal-msg__title">💬 {unreadCount(messages) > 1 ? t('{length} recados do seu personal', { length: messages.length }) : t('Recado do seu personal')}</div>
      {shown.map(m => <p key={m.id} className={expanded ? 'personal-msg__body' : 'personal-msg__body personal-msg__body--clamp'}>{m.body}</p>)}
      {long && (
        <button type="button" className="link-btn personal-msg__more" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
          {expanded ? t('Ver menos') : t('Ver mais')}
        </button>
      )}
      <div className="personal-msg__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={handleRead}>{t('Entendi')}</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => { window.location.hash = '#perfil'; }}>{t('Ver histórico')}</button>
      </div>
    </div>
  );
}
