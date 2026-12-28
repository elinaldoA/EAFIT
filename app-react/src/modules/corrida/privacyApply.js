import { applyZonesToRuns, RUN_SAVED_EVENT } from './runs';
import { applyZonesToWalks, WALK_SAVED_EVENT } from '../caminhada/walks';
import { applyZonesToRides, RIDE_SAVED_EVENT } from '../ciclismo/rides';
import { applyZonesToPendingRides } from '../ciclismo/pendingRides';
import { applyZonesToPendingWalks } from '../caminhada/pendingWalks';

// A zona de privacidade é da pessoa, não do esporte: criada em qualquer um deles,
// vale para as corridas, caminhadas e pedais já salvos.
const TARGETS = [
  [applyZonesToRuns, RUN_SAVED_EVENT],
  [applyZonesToWalks, WALK_SAVED_EVENT],
  [applyZonesToRides, RIDE_SAVED_EVENT],
];

// Tabela que ainda não existe no banco não tem o que esconder.
const noTable = err => err?.code === '42P01' || err?.code === 'PGRST205';

// Devolve { changed, failed }: quantas atividades mudaram e se alguma parte falhou.
export async function applyZonesEverywhere(userId, zones) {
  applyZonesToPendingRides(userId, zones);
  applyZonesToPendingWalks(userId, zones);
  let changed = 0;
  let failed = false;
  await Promise.all(TARGETS.map(async ([apply, savedEvent]) => {
    try {
      const n = await apply(userId, zones);
      if (n) {
        changed += n;
        window.dispatchEvent(new CustomEvent(savedEvent));
      }
    } catch (err) {
      if (noTable(err)) return;
      failed = true;
      console.error('applyZonesEverywhere:', err);
    }
  }));
  return { changed, failed };
}
