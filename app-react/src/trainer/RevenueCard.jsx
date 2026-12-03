import { useMemo } from 'react';
import { revenueByMonth, monthLabel } from '../lib/trainerTools';
import { formatMoney } from '../lib/trainerCharges';
import { t } from '../lib/i18n';
import IconText from '../components/IconText';

// Receita por mês: o que entrou (pelo dia do pagamento) nos últimos meses e o
// que está previsto para os próximos (cobranças abertas, pelo vencimento).
// O atraso aparece à parte, no mês em que venceu. Só números do controle manual
// de cobranças: o app não recebe dinheiro.
export default function RevenueCard({ charges, today, onExport }) {
  const months = useMemo(() => revenueByMonth(charges, today), [charges, today]);
  const max = Math.max(1, ...months.map(m => m.received + m.expected + m.overdue));
  const total = months.reduce((n, m) => n + m.received, 0);
  const upcoming = months.filter(m => m.month > today.slice(0, 7)).reduce((n, m) => n + m.expected, 0);
  if (!charges.some(c => c.status !== 'cancelled')) return null;

  return (
    <div className="dash-card revenue">
      <div className="dash-card__title-row">
        <div className="dash-card__title"><IconText>{t('📊 Receita por mês')}</IconText></div>
        {onExport && <button type="button" className="btn btn--ghost btn--sm" onClick={onExport}><IconText>{t('📥 CSV')}</IconText></button>}
      </div>
      <div className="revenue__rows" role="list">
        {months.map(m => (
          <div className={`revenue__row${m.current ? ' revenue__row--now' : ''}`} role="listitem" key={m.month}
            aria-label={t('{mes}: recebido {r}, previsto {p}, em atraso {o}', { mes: monthLabel(m.month), r: formatMoney(m.received), p: formatMoney(m.expected), o: formatMoney(m.overdue) })}>
            <span className="revenue__month">{monthLabel(m.month)}</span>
            <span className="revenue__bar" aria-hidden="true">
              <span className="revenue__seg revenue__seg--paid" style={{ width: `${(m.received / max) * 100}%` }} />
              <span className="revenue__seg revenue__seg--open" style={{ width: `${(m.expected / max) * 100}%` }} />
              <span className="revenue__seg revenue__seg--late" style={{ width: `${(m.overdue / max) * 100}%` }} />
            </span>
            <span className="revenue__value">{formatMoney(m.received + m.expected + m.overdue)}</span>
          </div>
        ))}
      </div>
      <p className="profile-field__hint m-0">
        <span className="revenue__key revenue__key--paid" /> {t('recebido')} · <span className="revenue__key revenue__key--open" /> {t('previsto')} · <span className="revenue__key revenue__key--late" /> {t('em atraso')}
      </p>
      <p className="profile-field__hint m-0">{t('Recebido nesse período: {r}. Previsto para os próximos meses: {p}.', { r: formatMoney(total), p: formatMoney(upcoming) })}</p>
    </div>
  );
}
