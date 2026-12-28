import { useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useToast } from '../../context/useToast';
import { trackEvent } from '../../lib/tracking';
import { t } from '../../lib/i18n';
import { cleanZones, ZONE_RADII, MAX_ZONES } from './route';
import { applyZonesEverywhere } from './privacyApply';
import { geoSupported } from './useGeoTracker';
import { isNative } from '../../lib/native';

// Posição pior que isso (m) não serve para marcar a zona.
const MAX_ZONE_ACCURACY_M = 100;
const NAMES = [t('Casa'), t('Trabalho'), t('Outro lugar')];

function currentPosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
  });
}

// Zonas de privacidade (aba Você de corrida, caminhada e pedal): lugares em volta
// dos quais o percurso nunca aparece no mapa, além dos 200 m das pontas. Ficam na
// conta (user_metadata.runZones), valem para as próximas atividades e são aplicadas
// na hora às já salvas, dos três esportes.
const RETRY_KEY = 'eafit_zones_retry';

function readRetry(userId) {
  try { return localStorage.getItem(RETRY_KEY) === userId; } catch { return false; }
}

export default function PrivacyZones() {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const zones = cleanZones(user?.user_metadata?.runZones);
  // Ficou atividade antiga sem a zona (falhou a aplicação): oferece aplicar de novo.
  const [retry, setRetry] = useState(() => readRetry(user?.id));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState(NAMES[0]);
  const [radius, setRadius] = useState(ZONE_RADII[1]);
  const [busy, setBusy] = useState(false);

  // Aplica às atividades salvas e avisa o resultado.
  async function applyToSaved(next, message) {
    const { changed, failed } = await applyZonesEverywhere(user.id, next);
    setRetry(failed);
    try {
      if (failed) localStorage.setItem(RETRY_KEY, user.id);
      else localStorage.removeItem(RETRY_KEY);
    } catch { /* sem storage: o aviso vale só nesta tela */ }
    if (failed) toast(t('⚠️ Zona salva, mas não foi possível esconder o trecho em todas as atividades antigas. Toque em “Aplicar de novo”.'));
    else if (!changed) toast(message);
    else toast(changed === 1 ? t('{v1} — 1 atividade atualizada', { v1: message }) : t('{v1} — {v2} atividades atualizadas', { v1: message, v2: changed }));
  }

  async function save(next, message) {
    const { error } = await updateProfile({ runZones: next });
    if (error) {
      toast(t('⚠️ Não foi possível salvar — tente novamente'));
      return false;
    }
    await applyToSaved(next, message);
    return true;
  }

  async function handleRetry() {
    setBusy(true);
    await applyToSaved(zones, t('Zonas aplicadas'));
    setBusy(false);
  }

  async function handleAdd() {
    if (!geoSupported()) return toast(isNative() ? t('📡 Não foi possível usar o GPS do aparelho') : t('📡 Este aparelho não tem GPS no navegador'));
    setBusy(true);
    try {
      const pos = await currentPosition();
      const acc = Math.round(pos.coords.accuracy);
      if (!(acc <= MAX_ZONE_ACCURACY_M)) {
        toast(t('📡 Localização imprecisa (±{v1} m) — tente de novo perto da janela ou ao ar livre', { v1: acc }));
        return;
      }
      const next = cleanZones([...zones, { lat: pos.coords.latitude, lon: pos.coords.longitude, r: radius, name }]);
      if (await save(next, t('🛡️ Zona “{v1}” criada', { v1: name }))) {
        trackEvent('run_zone', String(radius));
        setAdding(false);
      }
    } catch (err) {
      toast(err?.code === 1 ? (isNative()
        ? t('📡 Localização negada — libere para o EAFIT nas configurações do aparelho')
        : t('📡 Localização negada — libere nas configurações do navegador')) : t('📡 Não foi possível ler a localização'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(index) {
    setBusy(true);
    await save(zones.filter((_, i) => i !== index), t('Zona removida'));
    setBusy(false);
  }

  return (
    <div className="section-group">
      <div className="section-group__label">{t('Zonas de privacidade')}</div>
      <div className="dash-card run-zones">
        <p className="profile-field__hint">
          {t('O percurso nunca aparece no mapa perto destes lugares, além dos 200 m do começo e do fim. Vale para corridas, caminhadas e pedais, inclusive os já salvos.')}
        </p>
        {zones.length > 0 && (
          <ul className="run-zones__list">
            {zones.map((z, i) => (
              <li key={`${z.lat},${z.lon},${i}`}>
                <span>🛡️ <strong>{z.name || t('Zona {v1}', { v1: i + 1 })}</strong> · {t('{v1} m em volta', { v1: z.r })}</span>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => handleRemove(i)}>{t('Remover')}</button>
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <div className="run-zones__form">
            <div className="run-chips" role="group" aria-label={t('Nome da zona')}>
              {NAMES.map(n => (
                <button key={n} type="button" className={`run-chip${name === n ? ' run-chip--on' : ''}`} aria-pressed={name === n} onClick={() => setName(n)}>{n}</button>
              ))}
            </div>
            <div className="run-chips" role="group" aria-label={t('Tamanho da zona')}>
              {ZONE_RADII.map(r => (
                <button key={r} type="button" className={`run-chip${radius === r ? ' run-chip--on' : ''}`} aria-pressed={radius === r} onClick={() => setRadius(r)}>{t('{v1} m', { v1: r })}</button>
              ))}
            </div>
            <p className="profile-field__hint">{t('Fique no lugar que quer esconder e toque no botão: o app usa a sua posição agora como centro da zona.')}</p>
            <div className="run-zones__actions">
              <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleAdd}>
                {busy ? t('Lendo a localização…') : t('📍 Usar minha localização agora')}
              </button>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setAdding(false)}>{t('Cancelar')}</button>
            </div>
          </div>
        ) : zones.length < MAX_ZONES && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAdding(true)}>{t('+ Criar zona de privacidade')}</button>
        )}
        {retry && zones.length > 0 && (
          <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={handleRetry}>{t('Aplicar de novo')}</button>
        )}
        {zones.length > 0 && <p className="profile-field__hint">{t('Tirar uma zona não traz de volta os trechos já escondidos.')}</p>}
      </div>
    </div>
  );
}
