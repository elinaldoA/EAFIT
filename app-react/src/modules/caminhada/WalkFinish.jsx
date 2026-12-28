import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { elapsedMs, finishWalk, setLiveWalk, liveSteps, measuredSteps } from './liveWalk';
import { formatKm, formatSteps, formatDuration, walkSteps } from './walks';
import { saveWalkOrQueue } from './pendingWalks';
import { isRejectedByServer } from '../corrida/runs';
import { renderWalkCard, shareWalkCard } from './walkShareCard';
import WalkPhotoShare from './WalkPhotoShare';
import RouteDrawing from '../corrida/RouteDrawing';
import RunVideoShare, { canMakeVideo } from '../corrida/RunVideoShare';
import { privateRoute } from '../corrida/route';

// Resumo depois de salvar (a caminhada em andamento já acabou): confirma e oferece compartilhar.
export function WalkSaved({ record, onClose }) {
  const toast = useToast();
  const [sharing, setSharing] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const hasRoute = record.route?.length > 0;
  const [style, setStyle] = useState('mapa');
  const prepared = useRef(null);

  // O cartão é desenhado ao abrir o resumo: no toque em Compartilhar ele já está pronto
  // e o share nativo não perde o gesto.
  useEffect(() => {
    prepared.current = renderWalkCard(record, undefined, { style }).catch(() => null);
  }, [record, style]);

  async function share() {
    setSharing(true);
    try {
      const result = await shareWalkCard(record, prepared.current, { style });
      if (result === 'downloaded') toast(t('Imagem salva no aparelho'));
    } catch (err) {
      if (err?.name !== 'AbortError') toast(t('Não foi possível compartilhar.'));
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="run-live run-live--finish walk-live" role="dialog" aria-modal="true" aria-label={t('Caminhada salva')}>
      <div className="run-live__top"><span className="run-live__brand">EAFIT · Walk</span></div>
      <h2 className="run-live__title">{record.pending ? t('📶 Caminhada guardada no aparelho') : t('✅ Caminhada salva')}</h2>
      {record.pending && <p className="run-live__extra" role="status">{t('Ela sobe quando a internet voltar.')}</p>}
      <div className="run-live__clock run-live__clock--small">{t('{n} passos', { n: formatSteps(walkSteps(record)) })}</div>
      <p className="run-live__extra">{t('{km} km · {tempo}', { km: formatKm(record.distance_m), tempo: formatDuration(record.duration_s) })}</p>
      {hasRoute && <div className="run-live__route-preview"><RouteDrawing route={record.route} width={320} height={150} /></div>}
      {hasRoute && (
        <div className="photo-share__toggles" role="group" aria-label={t('Estilo do cartão')}>
          {[['mapa', t('🗺️ Mapa')], ['passos', t('👣 Passos')]].map(([key, label]) => (
            <button
              key={key} type="button" aria-pressed={style === key}
              className={`btn btn--sm ${style === key ? 'btn--primary' : 'btn--outline'}`}
              onClick={() => setStyle(key)}
            >{label}</button>
          ))}
        </div>
      )}
      <div className="run-live__actions">
        <button type="button" className="btn btn--primary run-live__btn" disabled={sharing} onClick={share}>{sharing ? t('Gerando…') : t('📤 Compartilhar')}</button>
        <button type="button" className="btn btn--outline run-live__btn" onClick={() => setPhotoOpen(true)}>{t('📸 Compartilhar com foto')}</button>
        {canMakeVideo(record) && (
          <button type="button" className="btn btn--outline run-live__btn" onClick={() => setVideoOpen(true)}>{t('🎬 Criar vídeo')}</button>
        )}
        <button type="button" className="btn btn--ghost run-live__btn" onClick={onClose}>{t('Concluir')}</button>
      </div>
      {photoOpen && <WalkPhotoShare walk={record} onClose={() => setPhotoOpen(false)} />}
      {videoOpen && <RunVideoShare kind="walk" run={record} onClose={() => setVideoOpen(false)} />}
    </div>
  );
}

// Fim da caminhada: confere distância e passos, notas e quem vê. Distância e passos
// corrigidos à mão valem quando o GPS falhou ou o aparelho não tem contador; sem
// mexer nos campos, ficam os valores medidos.
export default function WalkFinish({ walk, now, onBack, onSaved }) {
  const { user } = useAuth();
  const [km, setKm] = useState(() => formatKm(walk.meters));
  const [steps, setSteps] = useState(() => String(liveSteps(walk)));
  const [kmEdited, setKmEdited] = useState(false);
  const [stepsEdited, setStepsEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [visibility, setVisibility] = useState('amigos');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const totalS = Math.floor(elapsedMs(walk, now) / 1000);
  const zones = user?.user_metadata?.runZones;

  async function save() {
    const kmNum = Number(String(km).replace(',', '.'));
    const stepsNum = Math.round(Number(steps));
    if (kmEdited && !(kmNum >= 0 && kmNum <= 200)) return setError(t('Distância inválida (0 a 200 km).'));
    if (stepsEdited && !(stepsNum >= 0 && stepsNum <= 200000)) return setError(t('Passos inválidos.'));
    const row = finishWalk(walk, {
      now, notes, visibility, zones,
      meters: kmEdited ? kmNum * 1000 : undefined,
      steps: stepsEdited ? stepsNum : undefined,
    });
    setError('');
    setBusy(true);
    try {
      const { record, pending } = await saveWalkOrQueue(user.id, row);
      setLiveWalk(null);
      onSaved({ ...row, ...record, startedAt: walk.startedAt, pending });
    } catch (err) {
      console.error('saveWalk live:', err);
      setError(isRejectedByServer(err)
        ? t('O servidor não aceitou a caminhada. Confira a duração e a distância.')
        : t('Não foi possível salvar. Verifique a conexão e tente de novo: a caminhada continua guardada no aparelho.'));
      setBusy(false);
    }
  }

  return (
    <div className="run-live run-live--finish walk-live" role="dialog" aria-modal="true" aria-label={t('Finalizar caminhada')}>
      <div className="run-live__top"><span className="run-live__brand">EAFIT · Walk</span></div>
      <h2 className="run-live__title">{t('Fim da caminhada')}</h2>
      <p className="run-live__extra">{t('Tempo: {tempo}', { tempo: formatDuration(totalS) })}</p>
      {walk.route?.length > 0 && (
        <div className="run-live__route-preview">
          <RouteDrawing route={privateRoute(walk.route, zones)} width={320} height={150} />
          <span className="walk-card__hint">{t('Os 200 m do começo e do fim ficam de fora, para não mostrar onde você mora.')}</span>
        </div>
      )}
      <div className="walk-form">
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="wfKm">{t('Distância em km')}</label>
          <input id="wfKm" className="input" inputMode="decimal" value={km} onChange={e => { setKm(e.target.value); setKmEdited(true); }} />
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="wfSteps">{t('Passos')}</label>
          <input id="wfSteps" className="input" inputMode="numeric" value={stepsEdited ? steps : String(liveSteps(walk))} onChange={e => { setSteps(e.target.value); setStepsEdited(true); }} />
          <span className="profile-field__hint">{measuredSteps(walk) != null
            ? t('Contados pelo sensor do aparelho.')
            : walk.steps > 0 ? t('O sensor não contou a caminhada toda: calculamos pela distância.') : t('Sem sensor de passos: calculamos pela distância.')}</span>
        </div>
        <div className="profile-field">
          <label className="profile-field__label" htmlFor="wfNotes">{t('Notas')}</label>
          <input id="wfNotes" className="input" maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <label className="friends__privacy">
          <input type="checkbox" checked={visibility === 'amigos'} onChange={e => setVisibility(e.target.checked ? 'amigos' : 'privado')} />
          {t('Contar no ranking dos meus amigos')}
        </label>
        {error && <p className="walk-error" role="alert">{error}</p>}
      </div>
      <div className="run-live__actions">
        <button type="button" className="btn btn--primary run-live__btn" disabled={busy} onClick={save}>{busy ? t('Salvando…') : t('Salvar caminhada')}</button>
        <button type="button" className="btn btn--ghost run-live__btn" onClick={onBack}>{t('Voltar')}</button>
      </div>
      {confirmDiscard ? (
        <div className="run-live__extra">
          <span>{t('Descartar esta caminhada?')}</span>
          <button type="button" className="btn btn--outline btn--sm" onClick={() => setLiveWalk(null)}>{t('Descartar')}</button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(false)}>{t('Cancelar')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(true)}>{t('Descartar caminhada')}</button>
      )}
    </div>
  );
}
