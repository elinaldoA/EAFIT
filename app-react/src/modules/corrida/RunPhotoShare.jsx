import { useCallback, useState } from 'react';
import PhotoShareModal from '../../components/PhotoShareModal';
import { renderRunPhotoCard, shareRunPhoto, hasPhotoStat, RUN_PHOTO_STATS, RUN_PHOTO_LAYOUTS } from './runShareCard';

import { t } from '../../lib/i18n';
const STAT_LABELS = {
  percurso: 'Percurso',
  distancia: 'Distância',
  ritmo: 'Ritmo',
  tempo: 'Tempo',
  elevacao: 'Elevação',
  elevmax: 'Elev. máx.',
  passos: 'Passos',
  calorias: 'Calorias',
};

const LAYOUT_LABELS = {
  rodape: 'Números embaixo',
  coluna: 'Em coluna',
  lateral: 'Na lateral',
  painel: 'Painel',
  percurso: 'Percurso grande',
};

// Compartilhar a corrida numa foto da própria pessoa (câmera ou galeria), com o
// traçado e os números por cima, como no card de musculação.
export default function RunPhotoShare({ run, onClose }) {
  const [layout, setLayout] = useState('rodape');
  const render = useCallback((img, show) => renderRunPhotoCard(run, img, show, layout), [run, layout]);
  const share = useCallback(blob => shareRunPhoto(run, blob), [run]);
  // Só os dados que a corrida tem (sem GPS não há traçado nem elevação).
  const keys = RUN_PHOTO_STATS.filter(k => hasPhotoStat(run, k));
  // "Percurso grande" só faz sentido com o traçado do GPS.
  const layouts = RUN_PHOTO_LAYOUTS.filter(k => k !== 'percurso' || hasPhotoStat(run, 'percurso')).map(k => [k, t(LAYOUT_LABELS[k])]);
  return (
    <PhotoShareModal
      title={t('📸 Foto da corrida')}
      subtitle={t('Tire uma foto e mostre o percurso e os números')}
      ariaLabel={t('Foto com os dados da corrida')}
      previewAlt={t('Prévia da foto com os dados da corrida')}
      layouts={layouts}
      layout={layout}
      onLayout={setLayout}
      stats={keys.map(k => [k, t(STAT_LABELS[k])])}
      render={render}
      share={share}
      onClose={onClose}
    />
  );
}
