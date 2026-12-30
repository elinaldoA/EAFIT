import { t } from '../lib/i18n';

// Caixa da autorização de saúde, igual no convite, no código e no Perfil.
export default function HealthShareConsent({ checked, onChange }) {
  return (
    <label className="trainer-consent">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span><strong>{t('Compartilhar meus dados de saúde')}</strong><br />{t('Seu personal passa a ver seu peso e peso alvo, altura, medidas, check-ins (energia, sono e humor), relatos de dor ou desconforto, observações que você escreve nos treinos, lesões, restrições, medicamentos e as respostas do questionário de saúde (PAR-Q), e pode registrar e corrigir peso, peso alvo, altura, lesões e restrições, para montar treinos mais seguros. É opcional, e você pode desligar quando quiser em Perfil → Meu personal.')}</span>
    </label>
  );
}
