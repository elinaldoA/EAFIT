import { useState } from 'react';
import { startShare, endShare, shareUrl } from './liveShare';
import { useShare } from './useLiveShare';
import { isNative } from '../../lib/native';
import { t } from '../../lib/i18n';

// Botão e cartão de "acompanhar ao vivo" na tela da corrida (liveShare.js).
export default function LiveShareCard({ run, kind = 'run' }) {
  const walk = kind === 'walk';
  const share = useShare();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const active = !!share && !share.ending && share.runId === run.id;

  async function start() {
    setBusy(true);
    setMessage('');
    try {
      await startShare(run);
      setAsking(false);
    } catch (err) {
      console.error('startShare:', err);
      setMessage(t('Não deu para gerar o link. Confira a internet e tente de novo.'));
    } finally {
      setBusy(false);
    }
  }

  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage(t('Link copiado.'));
    } catch {
      setMessage(url);
    }
  }

  async function send() {
    const url = shareUrl(share.token, kind);
    setMessage('');
    if (!navigator.share) { await copy(url); return; }
    try {
      await navigator.share(walk
        ? { title: 'EAFIT · Walk', text: t('Acompanhe a minha caminhada ao vivo:'), url }
        : { title: 'EAFIT · Run', text: t('Acompanhe a minha corrida ao vivo:'), url });
    } catch (err) {
      if (err?.name !== 'AbortError') await copy(url);
    }
  }

  async function stop() {
    setMessage('');
    await endShare().catch(err => console.warn('endShare:', err));
  }

  const note = message && <p className="run-live__share-text" role="status">{message}</p>;

  if (active) {
    return (
      <div className="run-live__share">
        <strong>{t('📡 Compartilhando ao vivo')}</strong>
        {!isNative() && <p className="run-live__share-text">{t('Mantenha a tela ligada: no navegador, o envio para com a tela apagada.')}</p>}
        <div className="run-live__share-actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={send}>{t('Enviar link')}</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={stop}>{t('Parar de compartilhar')}</button>
        </div>
        {note}
      </div>
    );
  }

  if (!asking) {
    return (
      <button type="button" className="btn btn--outline btn--sm run-live__share-open" onClick={() => { setMessage(''); setAsking(true); }}>
        {t('📡 Compartilhar ao vivo')}
      </button>
    );
  }

  return (
    <div className="run-live__share">
      <strong>{t('Compartilhar ao vivo?')}</strong>
      <p className="run-live__share-text">{walk
        ? t('Quem tiver o link vê onde você está de verdade, mesmo perto de casa e dentro das zonas de privacidade, até a caminhada terminar. Envie só para quem você confia.')
        : t('Quem tiver o link vê onde você está de verdade, mesmo perto de casa e dentro das zonas de privacidade, até a corrida terminar. Envie só para quem você confia.')}</p>
      {!isNative() && <p className="run-live__share-text">{t('Mantenha a tela ligada: no navegador, o envio para com a tela apagada.')}</p>}
      <div className="run-live__share-actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={start} disabled={busy}>{busy ? t('Gerando…') : t('Gerar link')}</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsking(false)} disabled={busy}>{t('Cancelar')}</button>
      </div>
      {note}
    </div>
  );
}
