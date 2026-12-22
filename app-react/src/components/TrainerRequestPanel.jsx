import { useCallback, useEffect, useState } from 'react';
import { fetchMyTrainerRequest, friendlyTrainerRequestError, normalizeCref, requestTrainerAccess } from '../lib/trainerRequest';
import { locale, t } from '../lib/i18n';

// Pedido de acesso ao modo Personal com o CREF, conferido pela equipe. O estado
// vem sempre de my_trainer_request(): nada → formulário; pendente → em análise;
// aprovado/personal → modo personal; recusado → motivo e novo pedido.
// Usado no Perfil (ProfileTrainerRequestSection) e logo depois do cadastro de
// quem escolheu "Sou personal" (TrainerSignupPrompt).
//   onSubmitted: o pedido foi enviado.   onDismiss: mostra "Agora não" no formulário.
export default function TrainerRequestPanel({ toast, onSubmitted, onDismiss, onStatus }) {
  const [req, setReq] = useState(undefined);
  const [name, setName] = useState('');
  const [cref, setCref] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setReq(await fetchMyTrainerRequest()); } catch { setReq(prev => (prev === undefined ? null : prev)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Voltou para o app (a equipe pode ter decidido enquanto isso): consulta de novo.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', load);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', load); };
  }, [load]);

  useEffect(() => { if (req !== undefined) onStatus?.(req?.status || null); }, [req, onStatus]);

  async function submit() {
    setError('');
    const normalized = normalizeCref(cref);
    if (!normalized) { setError(t('CREF inválido. Use o formato 012345-G/SP.')); return; }
    if (name.trim().length < 5) { setError(t('Informe seu nome completo.')); return; }
    setBusy(true);
    try {
      await requestTrainerAccess(name.trim(), normalized, note.trim());
      toast?.(t('📨 Pedido enviado! Avisamos aqui no app quando for analisado.'));
      onSubmitted?.();
      await load();
    } catch (err) {
      setError(friendlyTrainerRequestError(err));
    } finally {
      setBusy(false);
    }
  }

  if (req === undefined) return <p className="profile-field__hint">{t('Carregando…')}</p>;
  if (req?.status === 'personal' || req?.status === 'aprovado') return <p className="profile-field__hint">{t('Seu acesso de personal já está liberado. Use o botão 🧑‍🏫 Personal no topo do app.')}</p>;
  if (req?.status === 'pendente') {
    return (
      <>
        <p className="profile-field__hint">
          {t('Pedido em análise (CREF {cref}). Avisamos aqui no app quando a equipe conferir.', { cref: req.cref })}
        </p>
        {req.created_at && (
          <p className="profile-field__hint">{t('Enviado em {date}.', { date: new Date(req.created_at).toLocaleDateString(locale) })}</p>
        )}
      </>
    );
  }

  return (
    <>
      {req?.status === 'recusado' && (
        <p className="profile-field__hint" role="status">
          {t('Seu último pedido não foi aprovado: {reason}', { reason: req.reason })}
        </p>
      )}
      <p className="profile-field__hint">
        {t('É personal trainer? Peça o acesso ao modo Personal para acompanhar seus alunos pelo app. A equipe confere seu CREF no CONFEF antes de liberar.')}
      </p>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="trainerReqName">{t('Nome completo (como no CREF)')}</label>
        <input id="trainerReqName" className="input input--sm" maxLength={120} value={name} onChange={e => setName(e.target.value)} />
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="trainerReqCref">{t('CREF')}</label>
        <input id="trainerReqCref" className="input input--sm" placeholder={t('Ex: 012345-G/SP')} maxLength={16} autoCapitalize="characters"
          value={cref} onChange={e => setCref(e.target.value)} />
      </div>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="trainerReqNote">{t('Onde você atende (opcional)')}</label>
        <input id="trainerReqNote" className="input input--sm" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      </div>
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
      <button type="button" className="btn btn--primary btn--full" disabled={busy || !name.trim() || !cref.trim()} onClick={submit}>
        {t('Pedir acesso de personal')}
      </button>
      {onDismiss && (
        <button type="button" className="btn btn--ghost btn--full" disabled={busy} onClick={onDismiss}>{t('Agora não')}</button>
      )}
    </>
  );
}
