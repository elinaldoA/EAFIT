import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getModalRoot } from '../../lib/modalRoot';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { cleanRoute } from './route';

// O botão só aparece com percurso e num aparelho que codifica vídeo.
export const canMakeVideo = run => typeof window !== 'undefined' && 'VideoEncoder' in window && cleanRoute(run?.route).length > 0;

// Gera o vídeo da corrida (ou da caminhada, com kind="walk"), mostra a prévia e compartilha. O compartilhar fica num
// toque separado: o share nativo exige o gesto ativo, e gerar leva alguns segundos.
export default function RunVideoShare({ run, kind = 'run', onClose }) {
  const walk = kind === 'walk';
  useBackToClose(onClose);
  const toast = useToast();
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [video, setVideo] = useState(null); // { blob, url }
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => document.body.classList.remove('modal-open');
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    let url = null;
    setVideo(null);
    setFailed(false);
    setProgress(0);
    (async () => {
      try {
        const { renderRunVideo } = await import('./runVideo');
        const blob = await renderRunVideo(run, { kind, signal: ctrl.signal, onProgress: f => { if (!ctrl.signal.aborted) setProgress(f); } });
        if (ctrl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setVideo({ blob, url });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        console.error('renderRunVideo:', err);
        setFailed(true);
      }
    })();
    return () => {
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [run, kind, attempt]);

  async function handleShare() {
    setSharing(true);
    try {
      const { shareRunVideo } = await import('./runVideo');
      const result = await shareRunVideo(run, video.blob, kind);
      if (result === 'downloaded') toast(t('🎬 Vídeo baixado'));
    } catch (err) {
      if (err?.name !== 'AbortError') toast(t('⚠️ Não foi possível compartilhar o vídeo'));
    } finally {
      setSharing(false);
    }
  }

  const pct = Math.round(progress * 100);
  return createPortal(
    <div className="summary-modal" role="dialog" aria-modal="true" aria-label={walk ? t('Vídeo da caminhada') : t('Vídeo da corrida')}>
      <div className="summary-modal__backdrop" onClick={onClose} />
      <div className="summary-modal__panel">
        <div className="summary-modal__header">
          <div>
            <h2 className="summary-modal__title">{walk ? t('🎬 Vídeo da caminhada') : t('🎬 Vídeo da corrida')}</h2>
            <p className="summary-modal__subtitle">{t('O começo e o fim do percurso e as suas zonas de privacidade não aparecem.')}</p>
          </div>
          <button type="button" className="summary-modal__close" aria-label={t('Fechar')} onClick={onClose}>✕</button>
        </div>
        <div className="summary-modal__body">
          {video ? (
            <video
              src={video.url} autoPlay loop muted playsInline controls
              style={{ display: 'block', width: '100%', maxWidth: 260, aspectRatio: '9 / 16', margin: '0 auto', borderRadius: 'var(--r-lg)', background: walk ? '#06140f' : '#06101a' }}
            />
          ) : failed ? (
            <p role="alert">{t('Não foi possível criar o vídeo neste aparelho. Verifique a internet e tente de novo.')}</p>
          ) : (
            <div role="status" style={{ textAlign: 'center', padding: '32px 0' }}>
              <p>{t('Criando o seu vídeo… {v1}%', { v1: pct })}</p>
              <progress value={pct} max="100" style={{ width: '100%', accentColor: walk ? '#059669' : '#0284c7' }} />
              <p className="profile-field__hint">{t('Leva alguns segundos. Deixe esta tela aberta.')}</p>
            </div>
          )}
        </div>
        <div className="summary-modal__footer">
          {video && (
            <button type="button" className="btn btn--primary btn--full" disabled={sharing} onClick={handleShare}>{t('📤 Compartilhar vídeo')}</button>
          )}
          {failed && (
            <button type="button" className="btn btn--primary btn--full" onClick={() => setAttempt(n => n + 1)}>{t('Tentar de novo')}</button>
          )}
          <button type="button" className="btn btn--outline btn--full" onClick={onClose}>{video || failed ? t('Fechar') : t('Cancelar')}</button>
        </div>
      </div>
    </div>,
    getModalRoot()
  );
}
