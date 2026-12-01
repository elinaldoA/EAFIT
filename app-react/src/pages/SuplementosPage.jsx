import { useAuth } from '../context/useAuth';
import { useAppConfig } from '../context/useAppConfig';
import { isFlagOn } from '../lib/appConfig';
import { t } from '../lib/i18n';
import Supplements from '../components/Supplements';

// Tela dedicada de suplementos e medicamentos (menu "Mais"): lista do dia com um
// toque para marcar o que já tomou, adesão da semana, cadastro e lembretes.
// O app só lembra e registra: não indica dose nem o que tomar.
export default function SuplementosPage() {
  const { user } = useAuth();
  const { config } = useAppConfig();
  const enabled = user && isFlagOn(config.flags, 'suplementos');

  return (
    <section id="page-suplementos" className="page active">
      {enabled ? (
        <Supplements userId={user.id} />
      ) : (
        <div className="state">
          <div className="state__icon" aria-hidden="true">💊</div>
          <div className="state__title">{t('Suplementos e medicamentos indisponíveis')}</div>
          <p>{t('Este recurso está desligado no momento.')}</p>
        </div>
      )}
    </section>
  );
}
