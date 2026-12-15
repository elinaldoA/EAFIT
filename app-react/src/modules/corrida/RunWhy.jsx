import { t } from '../../lib/i18n';

// Explicação longa de um número, recolhida: a tela fica limpa e quem quer saber
// "como é calculado" abre com um toque.
export default function RunWhy({ children }) {
  return (
    <details className="run-why">
      <summary>{t('Como é calculado')}</summary>
      <p>{children}</p>
    </details>
  );
}
