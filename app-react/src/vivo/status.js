// O que a página "ao vivo" mostra, a partir da resposta de get_live_share.

export const NO_SIGNAL_S = 180;
export const STILL_S = 300;

// 'ended' (link vencido ou inexistente) | 'finished' | 'waiting' | 'nosignal'
// | 'paused' | 'still' | 'moving'
export function liveStatus(data) {
  if (!data) return 'ended';
  if (data.finished) return 'finished';
  if (data.seenS === null || data.lat === null) {
    return data.seenS > NO_SIGNAL_S ? 'nosignal' : 'waiting';
  }
  // Sem sinal vem antes: sem notícia não dá para dizer se a pessoa parou.
  if (data.seenS > NO_SIGNAL_S) return 'nosignal';
  if (data.paused) return 'paused';
  if (data.stillS > STILL_S) return 'still';
  return 'moving';
}

// Trajeto em graus ([[lat, lon]]) para o formato de percurso do mapa (route.js),
// terminando na posição atual.
export function toRoute(data) {
  const points = [...(data?.trail || [])];
  if (Number.isFinite(data?.lat) && Number.isFinite(data?.lon)) points.push([data.lat, data.lon]);
  if (!points.length) return [];
  if (points.length === 1) points.push(points[0]);
  return [points.map(([lat, lon]) => [Math.round(lat * 1e5), Math.round(lon * 1e5)])];
}
