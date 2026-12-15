import { useState } from 'react';
import { useToast } from '../../context/useToast';
import { t } from '../../lib/i18n';
import { walkMedals, nextMedals, medalProgressText } from './walkMedalList';
import { shareMedalCard } from './walkShareCard';

// Medalhas do Walk na aba Desafios: as conquistadas acendem e abrem o
// compartilhamento; as fechadas mostram o quanto falta.
export default function WalkMedals({ walks, stepGoal }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const medals = walkMedals(walks, stepGoal);
  const done = medals.filter(m => m.unlocked).length;
  // Mostra as conquistadas e só a próxima de cada família: o resto aparece quando chegar a vez.
  const next = new Set(nextMedals(walks, stepGoal).map(m => m.id));
  const shown = medals.filter(m => m.unlocked || next.has(m.id));

  async function share(m) {
    setBusy(m.id);
    try {
      if ((await shareMedalCard(m)) === 'downloaded') toast(t('🖼️ Imagem baixada'));
    } catch (err) {
      if (err?.name !== 'AbortError') toast(t('⚠️ Não foi possível gerar a imagem'));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="section-group">
      <div className="section-group__label">{t('Medalhas')} · {done}/{medals.length}</div>
      <ul className="run-badges">
        {shown.map(m => (
          <li key={m.id} className={`run-badge${m.unlocked ? ' run-badge--on' : ''}`}>
            <span className="run-badge__icon" aria-hidden="true">{m.icon}</span>
            <span className="run-badge__title">{m.title}</span>
            {m.unlocked ? (
              <button type="button" className="run-badge__state walk-medal-share" disabled={busy === m.id} onClick={() => share(m)}>
                {busy === m.id ? t('Gerando imagem…') : t('Compartilhar')}
              </button>
            ) : (
              <span className="run-badge__state">{medalProgressText(m)}</span>
            )}
            {!m.unlocked && <span className="run-badge__bar" aria-hidden="true"><span style={{ width: `${Math.floor(m.progress * 100)}%` }} /></span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
