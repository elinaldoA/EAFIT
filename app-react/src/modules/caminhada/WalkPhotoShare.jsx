import { useCallback } from 'react';
import PhotoShareModal from '../../components/PhotoShareModal';
import { renderWalkPhotoCard, shareWalkPhoto, WALK_PHOTO_STATS } from './walkShareCard';

import { t } from '../../lib/i18n';
const STAT_LABELS = {
  percurso: 'Percurso',
  passos: 'Passos',
  distancia: 'Distância',
  tempo: 'Tempo',
};

// Compartilhar a caminhada numa foto da própria pessoa (câmera ou galeria).
export default function WalkPhotoShare({ walk, onClose }) {
  const render = useCallback((img, show) => renderWalkPhotoCard(walk, img, show), [walk]);
  const share = useCallback(blob => shareWalkPhoto(walk, blob), [walk]);
  const keys = WALK_PHOTO_STATS.filter(k => k !== 'percurso' || walk.route?.length > 0);
  return (
    <PhotoShareModal
      title={t('📸 Foto da caminhada')}
      subtitle={t('Tire uma foto e mostre os passos e os números')}
      ariaLabel={t('Foto com os dados da caminhada')}
      previewAlt={t('Prévia da foto com os dados da caminhada')}
      stats={keys.map(k => [k, t(STAT_LABELS[k])])}
      render={render}
      share={share}
      onClose={onClose}
    />
  );
}
