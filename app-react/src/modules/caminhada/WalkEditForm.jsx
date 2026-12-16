import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { todayDate } from '../../data/treinoData';
import { decimal, t } from '../../lib/i18n';
import { editedWalk, updateWalk } from './walks';

// Edição de uma caminhada salva, no lugar da linha dela no histórico (aba Você).
export default function WalkEditForm({ walk, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    date: walk.walk_date,
    minutes: String(Math.max(1, Math.round(walk.duration_s / 60))),
    km: walk.distance_m ? decimal(String(walk.distance_m / 1000)) : '',
    steps: walk.steps == null ? '' : String(walk.steps),
    notes: walk.notes || '',
    visibility: walk.visibility || 'amigos',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = key => ({ value: form[key], onChange: e => setForm(f => ({ ...f, [key]: e.target.value })) });

  async function submit(e) {
    e.preventDefault();
    if (form.date > todayDate()) return setError(t('A data não pode ser no futuro.'));
    const { patch, error: invalid } = editedWalk(walk, form);
    if (invalid) return setError(invalid);
    setError('');
    setBusy(true);
    try {
      await updateWalk(user.id, walk.id, patch);
      toast(t('Caminhada atualizada'));
      onClose();
    } catch (err) {
      console.error('updateWalk:', err);
      setError(t('Não foi possível salvar. Verifique a conexão e tente de novo.'));
      setBusy(false);
    }
  }

  return (
    <form className="walk-form walk-edit" onSubmit={submit} noValidate>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkEdit-date">{t('Data')}</label>
        <input type="date" className="input" max={todayDate()} id="walkEdit-date" {...field('date')} />
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkEdit-minutes">{t('Minutos')}</label>
        <input className="input" inputMode="numeric" id="walkEdit-minutes" {...field('minutes')} />
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkEdit-km">{t('Distância em km (opcional)')}</label>
        <input className="input" inputMode="decimal" id="walkEdit-km" {...field('km')} />
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkEdit-steps">{t('Passos (opcional)')}</label>
        <input className="input" inputMode="numeric" id="walkEdit-steps" {...field('steps')} />
        <span className="profile-field__hint">{t('Sem os passos, calculamos pela distância.')}</span>
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="walkEdit-notes">{t('Notas')}</label>
        <input className="input" maxLength={500} id="walkEdit-notes" {...field('notes')} />
      </div>
      <label className="friends__privacy">
        <input type="checkbox" checked={form.visibility === 'amigos'} onChange={e => setForm(f => ({ ...f, visibility: e.target.checked ? 'amigos' : 'privado' }))} />
        {t('Contar no ranking dos meus amigos')}
      </label>
      {error && <p className="walk-error" role="alert">{error}</p>}
      <div className="walk-edit__actions">
        <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>{busy ? t('Salvando…') : t('Salvar')}</button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={onClose}>{t('Cancelar')}</button>
      </div>
    </form>
  );
}
