import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../context/useToast';
import { fmtDate } from '../lib/utils';
import { fetchNotes, addNote, deleteNote, friendlyInsightError } from '../lib/trainerInsights';

import { useDeferredRemoval } from '../lib/useDeferredRemoval';
import { t } from '../lib/i18n';
import IconText from '../components/IconText';
// Anotações privadas do personal sobre o aluno (lesões, combinados…). O aluno
// nunca vê isto.
export default function ClientNotes({ clientId }) {
  const toast = useToast();
  const [notes, setNotes] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const removal = useDeferredRemoval();

  const reload = useCallback(() => {
    fetchNotes(clientId).then(setNotes).catch(err => { console.error('fetchNotes:', err); setNotes([]); });
  }, [clientId]);
  useEffect(() => { reload(); }, [reload]);

  async function handleAdd() {
    const body = text.trim();
    if (!body) return;
    setBusy(true); setError('');
    try { await addNote(clientId, body); setText(''); reload(); }
    catch (err) { setError(friendlyInsightError(err)); }
    finally { setBusy(false); }
  }

  // Some na hora; apaga no servidor em 6s (ou ao sair da tela), a não ser que
  // desfaça — assim a anotação volta com a data e o texto de antes.
  function handleDelete(id) {
    removal.schedule(id, async () => {
      try { await deleteNote(id); } catch { toast(t('❌ Não foi possível apagar')); }
      reload();
    });
    toast(t('Anotação apagada'), 6000, {
      action: { label: t('Desfazer'), onClick: () => removal.undo(id) },
    });
  }

  return (
    <div className="dash-card">
      <div className="dash-card__title"><IconText>{t('📝 Anotações privadas')}</IconText></div>
      <p className="profile-field__hint mt-0">{t('Só você vê. Use para lesões, combinados e observações.')}</p>
      <textarea className="input input--sm" rows={2} maxLength={1000} aria-label={t('Nova anotação')}
        placeholder={t('Ex.: dor no ombro direito, evitar desenvolvimento por 2 semanas')} value={text} onChange={e => setText(e.target.value)} />
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
      <button type="button" className="btn btn--outline btn--sm" style={{ marginTop: 8 }} disabled={busy || !text.trim()} onClick={handleAdd}>
        {busy ? t('Salvando…') : t('Salvar anotação')}
      </button>

      {(notes || []).filter(n => !removal.hidden.has(n.id)).map(n => (
        <div className="sent-msg" key={n.id}>
          <div className="sent-msg__head">
            <small>{fmtDate(String(n.at).slice(0, 10))}</small>
            <button type="button" className="plan-row__del" aria-label={t('Apagar anotação')} onClick={() => handleDelete(n.id)}>✕</button>
          </div>
          <p className="sent-msg__body">{n.body}</p>
        </div>
      ))}
    </div>
  );
}
