// Página pública "acompanhar ao vivo" (vivo.html#código): sem login, sem React
// e sem o cliente do Supabase, para abrir rápido no celular de quem recebe.
import { mapView } from '../modules/corrida/route';
import { tileSrc } from '../modules/corrida/mapStyle';
import { formatClock, formatKm } from './format';
import { liveStatus, toRoute } from './status';
import { t } from '../lib/i18n';

const POLL_MS = 15000;
const $ = id => document.getElementById(id);
const token = () => location.hash.slice(1);
// Link vindo do EAFIT Walk (liveShare.js).
const walk = new URLSearchParams(location.search).get('m') === 'walk';

const minutes = s => Math.max(1, Math.round(s / 60));

function headline(status, data) {
  const name = data?.name || t('Quem compartilhou');
  switch (status) {
    case 'ended': return t('Este link não está mais ativo.');
    case 'finished': return walk ? t('{name} encerrou a caminhada.', { name }) : t('{name} encerrou a corrida.', { name });
    case 'waiting': return t('Esperando a primeira posição de {name}…', { name });
    case 'nosignal': return t('Sem sinal há {min} min. Pode ser só falta de internet ou a tela do celular apagada.', { min: minutes(data.seenS) });
    case 'paused': return walk ? t('{name} pausou a caminhada.', { name }) : t('{name} pausou a corrida.', { name });
    case 'still': return t('{name} não sai do mesmo lugar há {min} min.', { name, min: minutes(data.stillS) });
    default: return walk ? t('{name} está caminhando.', { name }) : t('{name} está correndo.', { name });
  }
}

function drawMap(data) {
  const box = $('map');
  const route = toRoute(data);
  box.hidden = !route.length;
  if (!route.length) return;
  const w = box.clientWidth;
  const h = box.clientHeight;
  const view = mapView(route, w, h, 32);
  if (!view) return;
  const tiles = view.tiles.map(tile => {
    const img = document.createElement('img');
    img.alt = '';
    img.src = tileSrc(tile);
    img.style.left = `${tile.left}px`;
    img.style.top = `${tile.top}px`;
    return img;
  });
  $('tiles').replaceChildren(...tiles);
  const svg = $('line');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  $('path').setAttribute('d', view.paths.join(' '));
  $('dot').setAttribute('cx', view.end[0]);
  $('dot').setAttribute('cy', view.end[1]);
}

function render(data) {
  const status = liveStatus(data);
  const el = $('status');
  el.textContent = headline(status, data);
  el.dataset.status = status;
  const live = !!data && !data.finished;
  $('stats').hidden = !data;
  if (data) {
    $('km').textContent = `${formatKm(data.meters)} ${t('km')}`;
    $('time').textContent = formatClock(Math.floor(data.elapsedMs / 1000));
  }
  $('seen').textContent = live && data.seenS !== null
    ? (data.seenS < 60 ? t('Último sinal agora há pouco') : t('Último sinal há {min} min', { min: minutes(data.seenS) }))
    : '';
  const maps = $('open-map');
  maps.hidden = !(live && data.lat !== null);
  if (!maps.hidden) maps.href = `https://www.openstreetmap.org/?mlat=${data.lat}&mlon=${data.lon}#map=17/${data.lat}/${data.lon}`;
  drawMap(live ? data : null);
  return status;
}

async function fetchShare(code) {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_live_share`, {
    method: 'POST',
    headers: {
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_token: code }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let timer;
let last;

async function refresh() {
  clearTimeout(timer);
  try {
    const code = token();
    last = code ? await fetchShare(code) : null;
    const status = render(last);
    $('offline').hidden = true;
    if (status === 'ended' || status === 'finished') return;
  } catch (err) {
    console.warn('vivo:', err);
    // Mantém o que já está na tela e avisa que ela pode estar velha.
    $('offline').hidden = false;
  }
  timer = setTimeout(refresh, POLL_MS);
}

if (walk) {
  document.title = t('EAFIT Walk — ao vivo');
  $('brand').textContent = 'Walk';
}
$('status').textContent = t('Carregando…');
$('open-map').textContent = t('Abrir no mapa');
$('offline').textContent = t('Sem conexão neste aparelho: a posição abaixo pode estar desatualizada.');
$('credit').textContent = t('Mapa © colaboradores do OpenStreetMap');

addEventListener('hashchange', refresh);
addEventListener('resize', () => { if (last && !last.finished) drawMap(last); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();
