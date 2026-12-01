import { useEffect, useState } from 'react';
import { SEASON_CHANGE_EVENT, applyAdminSeason, fetchSeason, isAdminSeasonOff, liveTheme } from '../lib/season';

// Busca o tema de temporada no boot (leitura pública, vale também no login) e
// de novo quando o admin salva a agenda ou liga/desliga o tema no navegador.
// Sem rede ou sem tema, o painel fica com as cores de sempre.
export default function SeasonTheme() {
  const [theme, setTheme] = useState('');
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const season = await fetchSeason();
        if (!alive) return;
        const live = isAdminSeasonOff() ? '' : liveTheme(season);
        applyAdminSeason(live);
        setTheme(live);
      } catch { /* fica sem tema */ }
    }
    load();
    window.addEventListener(SEASON_CHANGE_EVENT, load);
    return () => { alive = false; window.removeEventListener(SEASON_CHANGE_EVENT, load); };
  }, []);
  // No Natal: flocos de neve, monte de neve com presentes e o trenó (src/season.css).
  // Só enfeite: sem toque e escondido do leitor de tela.
  if (theme !== 'natal') return null;
  return (
    <div className="season-fx" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => <span key={i} className="season-bubble" />)}
      <span className="season-snowbank" />
      <span className="season-gifts" />
      <span className="season-sleigh" />
    </div>
  );
}
