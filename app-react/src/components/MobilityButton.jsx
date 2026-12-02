import { useState } from 'react';
import { buildMobilityRoutine, routineSeconds, isMobilityDone } from '../lib/mobility';
import MobilitySession from './MobilitySession';

import { t } from '../lib/i18n';

const LABELS = {
  pre: () => t('🔥 Mobilidade pré-treino'),
  pos: () => t('🧘 Alongamento pós-treino'),
  rest: () => t('🧘 Alongamento do dia'),
};

// Botão que monta a rotina na hora (músculos do dia) e abre a sessão guiada.
// kind: 'pre' | 'pos' | 'rest' (dia de descanso: corpo todo, mais longo).
// Módulos com rotina própria (Run) passam `routine` pronta, `label`, `doneKey`
// (marca de feito separada da musculação) e `doneLead` (texto do fim).
export default function MobilityButton({ kind, muscles, minutes, routine: given, label, doneKey, doneLead, className = 'btn btn--ghost btn--sm' }) {
  const [moves, setMoves] = useState(null);
  const phase = kind === 'pre' ? 'pre' : 'pos';
  const routine = given || buildMobilityRoutine(kind === 'rest' ? null : muscles, phase, minutes);
  const min = Math.max(1, Math.round(routineSeconds(routine) / 60));
  const key = doneKey || phase;
  const done = isMobilityDone(key);
  const title = label || LABELS[kind]();

  return (
    <>
      <button type="button" className={className} onClick={() => setMoves(routine)}>
        {title} · {done ? t('feito ✓') : t('{m} min', { m: min })}
      </button>
      {moves && (
        <MobilitySession
          moves={moves} phase={phase} doneKey={key} doneLead={doneLead}
          title={title}
          onClose={() => setMoves(null)}
        />
      )}
    </>
  );
}
