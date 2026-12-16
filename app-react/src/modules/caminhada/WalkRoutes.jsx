import { useMemo, useState } from 'react';
import { fmtDate } from '../../lib/utils';
import { t } from '../../lib/i18n';
import { groupRoutes } from '../corrida/ghost';
import RouteDrawing from '../corrida/RouteDrawing';
import RoutePlanner from '../corrida/RoutePlanner';
import { formatClock } from '../corrida/runs';
import { formatKm } from './walks';

const SHOWN = 3;

// Rotas do EAFIT Walk (aba Caminhar): os percursos que você já caminhou, agrupados quando
// são o mesmo caminho (a mesma estimativa do Run), e o planejador de rotas do Run para
// desenhar um caminho novo e levar o GPX para o relógio. Sai das caminhadas salvas, sem tabela.
export default function WalkRoutes({ walks }) {
  const [all, setAll] = useState(false);
  const [planning, setPlanning] = useState(false);
  const groups = useMemo(
    () => groupRoutes((walks || []).map(w => ({ ...w, started_at: w.created_at || w.walk_date })), 1),
    [walks],
  );
  const list = all ? groups : groups.slice(0, SHOWN);
  return (
    <div className="walk-card walk-routes">
      <span className="walk-card__label">{t('Minhas rotas')}</span>
      {groups.length === 0 ? (
        <p className="walk-card__hint">{t('Suas rotas aparecem aqui depois da primeira caminhada com GPS (a partir de 1 km).')}</p>
      ) : (
        <ul className="run-list">
          {list.map(g => (
            <li key={g.last.client_id || g.last.id} className="run-route walk-route">
              <RouteDrawing route={g.last.route} width={96} height={72} className="run-route__map" />
              <div className="run-route__info">
                <strong>{t('{v1} km', { v1: formatKm(g.last.distance_m) })}</strong>
                <span>{g.count === 1 ? t('1 vez · em {v1}', { v1: fmtDate(g.last.walk_date) }) : t('{v1} vezes · última em {v2}', { v1: g.count, v2: fmtDate(g.last.walk_date) })}</span>
                {g.count > 1 && <span>{t('👑 Mais rápida: {v1}', { v1: formatClock(g.best.duration_s) })}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {groups.length > SHOWN && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAll(a => !a)}>
          {all ? t('Ver menos') : t('Ver todas as rotas ({v1})', { v1: groups.length })}
        </button>
      )}
      <button type="button" className="btn btn--outline btn--block" onClick={() => setPlanning(true)}>{t('🗺️ Planejar uma rota')}</button>
      {planning && <RoutePlanner onClose={() => setPlanning(false)} sessions={walks || []} noun="caminhadas" />}
    </div>
  );
}
