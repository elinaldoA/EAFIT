import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  pct, formatMl, scoreLevel, SCORE_BADGE,
  fetchWellbeingOverview, fetchWellbeingByDay, fetchLowCheckinUsers, fetchProteinOverview, fetchProteinByDay, fetchKcalOverview, fetchNutritionDiary,
} from '../lib/insights';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';
import HealthHidden from '../components/HealthHidden';
import { useAdminAccess } from '../context/useAdminAccess';
import LineChart from '../components/charts/LineChart';
import { softFail } from '../lib/softFail';

const PERIODS = [7, 14, 30];

const fmt = (v, suffix = '') => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}${suffix}`);
const dayLabel = iso => iso.slice(8, 10);
const dayMonth = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function Score({ value }) {
  if (value === null || value === undefined) return '—';
  return <span className={`badge ${SCORE_BADGE[scoreLevel(value)]}`}>{fmt(value)}</span>;
}

// Linha por dia. `value` devolve o número do dia; `extra` o detalhe da dica.
function DayLine({ days, value, label, extra, ariaLabel }) {
  const points = days.map(d => ({ ...d, v: value(d) || 0 }));
  return (
    <LineChart
      points={points} series={[{ key: 'v', label }]} ariaLabel={ariaLabel}
      label={d => dayLabel(d.day)} title={d => `Dia ${dayMonth(d.day)}`} extra={extra}
    />
  );
}

export default function Wellbeing() {
  const seesHealth = useAdminAccess().can('users');
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    // Proteína é buscada à parte: antes de a migration admin_protein_insights
    // rodar no banco as RPCs não existem, e isso não pode derrubar a tela.
    const kcal = fetchKcalOverview(days).catch(softFail('Bem-estar: calorias', null));
    const protein = Promise.all([fetchProteinOverview(days), fetchProteinByDay(days), kcal])
      .then(([overview, byDay, kcalOv]) => (overview ? { overview, byDay, kcal: kcalOv } : null))
      .catch(softFail('Bem-estar: proteína', null));
    // Diário por refeição: migration admin_nutrition_diary, também opcional.
    const diary = fetchNutritionDiary(days).catch(softFail('Bem-estar: diário', null));
    Promise.all([fetchWellbeingOverview(days), fetchWellbeingByDay(days), seesHealth ? fetchLowCheckinUsers(days) : null, protein, diary])
      .then(([overview, byDay, low, prot, dia]) => { if (active) setData({ overview, byDay, low, protein: prot, diary: dia }); })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [days, seesHealth]);

  const o = data?.overview;
  const hitPct = o ? pct(o.waterHitDays, o.waterDays) : null;
  const po = data?.protein?.overview;
  const proteinHitPct = po ? pct(po.hitDays, po.goalDays) : null;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Bem-estar</h1>
          <p className="page-subtitle">
            O que os usuários registram além do treino: check-in diário (energia, sono e humor, de 1 a 5),
            medidas corporais, água e proteína. Contas de admin ficam de fora.
          </p>
        </div>
        <div className="seg" role="group" aria-label="Período">
          {PERIODS.map(d => (
            <button
              key={d} type="button" aria-pressed={days === d}
              className={`seg__btn${days === d ? ' seg__btn--active' : ''}`}
              onClick={() => setDays(d)}
            >
              {d} dias
            </button>
          ))}
        </div>
      </div>

      {loading && <Loading />}
      {error && <p className="form-msg form-msg--error" role="alert">{error}</p>}

      {!loading && !error && o && (
        <>
          <div className="card">
            <h2 className="section-title">Check-in diário</h2>
            <div className="tile-grid">
              <div className="tile">
                <div className="tile__value">{o.checkinUsers}</div>
                <div className="tile__label">usuários fizeram check-in ({fmt(pct(o.checkinUsers, o.users), '%')} da base)</div>
              </div>
              <div className="tile"><div className="tile__value">{fmt(o.energy)}</div><div className="tile__label">energia média</div></div>
              <div className="tile"><div className="tile__value">{fmt(o.sleep)}</div><div className="tile__label">sono médio</div></div>
              <div className="tile"><div className="tile__value">{fmt(o.mood)}</div><div className="tile__label">humor médio</div></div>
            </div>
            {o.checkins === 0 ? <p className="card-note">Nenhum check-in no período.</p> : (
              <>
                <DayLine
                  days={data.byDay} value={d => d.checkins} label="Check-ins" ariaLabel={`Check-ins por dia, últimos ${days} dias`}
                  extra={d => `energia ${fmt(d.energy)} · sono ${fmt(d.sleep)} · humor ${fmt(d.mood)}`}
                />
                <p className="card-note">Check-ins por dia. Passe o mouse no gráfico para ver as médias do dia.</p>
              </>
            )}
          </div>

          <div className="card">
            <h2 className="section-title">
              Energia ou sono baixos
              {o.lowUsers > 0 && <span className="badge badge--warning">{o.lowUsers}</span>}
            </h2>
            <p className="user-detail__meta" style={{ margin: '0 0 10px' }}>
              Quem fez 3 ou mais check-ins no período e ficou com média de energia ou de sono em 2 ou menos.
              Vale conferir se o plano está pesado demais.
            </p>
            {!seesHealth || !data.low ? <HealthHidden /> : data.low.length === 0 ? <EmptyState icon="🌤️" label="Ninguém com energia ou sono baixos no período." /> : (
              <div className="table-wrap">
                <table className="resp-table" aria-label="Energia ou sono baixos">
                  <thead><tr><th scope="col">Usuário</th><th scope="col">Check-ins</th><th scope="col">Energia</th><th scope="col">Sono</th><th scope="col">Humor</th><th scope="col">Último</th></tr></thead>
                  <tbody>
                    {data.low.map(u => (
                      <tr key={u.userId}>
                        <td data-label="Usuário">
                          <Link className="btn btn--ghost btn--small" to={`/users/${u.userId}`}>{u.name}</Link>
                          <div className="user-detail__meta">{u.email}</div>
                        </td>
                        <td data-label="Check-ins">{u.checkins}</td>
                        <td data-label="Energia"><Score value={u.energy} /></td>
                        <td data-label="Sono"><Score value={u.sleep} /></td>
                        <td data-label="Humor"><Score value={u.mood} /></td>
                        <td data-label="Último">{u.last ? u.last.split('-').reverse().join('/') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="two-col">
            <div className="card">
              <h2 className="section-title">Hidratação</h2>
              <div className="tile-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
                <div className="tile">
                  <div className="tile__value">{o.waterUsers}</div>
                  <div className="tile__label">usuários registraram água ({fmt(pct(o.waterUsers, o.users), '%')})</div>
                </div>
                <div className="tile"><div className="tile__value">{formatMl(o.waterAvgMl)}</div><div className="tile__label">média por dia registrado</div></div>
                <div className="tile"><div className="tile__value">{fmt(hitPct, '%')}</div><div className="tile__label">dos dias registrados bateram a meta</div></div>
              </div>
              {o.waterDays > 0 && (
                <DayLine
                  days={data.byDay} value={d => d.waterUsers} label="Usuários" ariaLabel={`Usuários que registraram água por dia, últimos ${days} dias`}
                  extra={d => `média ${formatMl(d.waterAvgMl)} · ${d.waterHits} na meta`}
                />
              )}
              <p className="card-note">
                Usuários que registraram água por dia. A meta é a de cada um: a que a pessoa definiu no Perfil ou
                35 ml por kg de peso.
              </p>
            </div>

            <div className="card">
              <h2 className="section-title">Medidas corporais</h2>
              <div className="tile-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
                <div className="tile">
                  <div className="tile__value">{o.measureUsers}</div>
                  <div className="tile__label">usuários registraram medidas ({fmt(pct(o.measureUsers, o.users), '%')})</div>
                </div>
                <div className="tile"><div className="tile__value">{o.measures}</div><div className="tile__label">registros no período</div></div>
              </div>
              <p className="card-note">
                Cintura, quadril, peito, braço e coxa. Os valores de cada pessoa ficam no detalhe do usuário, na aba Perfil.
              </p>
            </div>
          </div>

          {po && (
            <div className="card">
              <h2 className="section-title">Proteína</h2>
              <div className="tile-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
                <div className="tile">
                  <div className="tile__value">{po.proteinUsers}</div>
                  <div className="tile__label">usuários registraram proteína ({fmt(pct(po.proteinUsers, po.users), '%')})</div>
                </div>
                <div className="tile"><div className="tile__value">{po.proteinAvgG === null ? '—' : `${po.proteinAvgG} g`}</div><div className="tile__label">média por dia registrado</div></div>
                <div className="tile"><div className="tile__value">{fmt(proteinHitPct, '%')}</div><div className="tile__label">dos dias registrados bateram a meta</div></div>
                {data.protein.kcal && data.protein.kcal.days > 0 && (
                  <>
                    <div className="tile">
                      <div className="tile__value">{data.protein.kcal.users}</div>
                      <div className="tile__label">usuários registraram calorias ({fmt(pct(data.protein.kcal.users, po.users), '%')})</div>
                    </div>
                    <div className="tile"><div className="tile__value">{data.protein.kcal.avgKcal === null ? '—' : `${data.protein.kcal.avgKcal} kcal`}</div><div className="tile__label">média por dia registrado</div></div>
                  </>
                )}
              </div>
              {po.proteinDays > 0 && (
                <DayLine
                  days={data.protein.byDay} value={d => d.users} label="Usuários" ariaLabel={`Usuários que registraram proteína por dia, últimos ${days} dias`}
                  extra={d => `média ${d.avgG === null ? '—' : `${d.avgG} g`} · ${d.hits} na meta`}
                />
              )}
              <p className="card-note">
                Usuários que registraram proteína por dia. A meta é a estimada pelo perfil de cada um (peso e meta
                principal); quem não preencheu sexo, idade, peso e altura fica fora do "bateram a meta".
              </p>
            </div>
          )}

          {data.diary && data.diary.entries > 0 && (
            <div className="card">
              <h2 className="section-title">Diário de alimentos</h2>
              <div className="tile-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
                <div className="tile">
                  <div className="tile__value">{data.diary.entryUsers}</div>
                  <div className="tile__label">usuários usaram o diário por refeição{po ? ` (${fmt(pct(data.diary.entryUsers, po.users), '%')})` : ''}</div>
                </div>
                <div className="tile"><div className="tile__value">{data.diary.entries}</div><div className="tile__label">alimentos registrados</div></div>
                <div className="tile">
                  <div className="tile__value">{data.diary.barcodeUsers}</div>
                  <div className="tile__label">usuários leram código de barras ({data.diary.barcodeEntries} registros)</div>
                </div>
                <div className="tile">
                  <div className="tile__value">{data.diary.foodUsers}</div>
                  <div className="tile__label">usuários com atalhos próprios ({data.diary.foods} no total)</div>
                </div>
              </div>

              <h3 className="subsection-title">Por refeição</h3>
              <table className="resp-table" aria-label="Por refeição">
                <thead><tr><th scope="col">Refeição</th><th scope="col">Registros</th><th scope="col">Usuários</th><th scope="col">kcal médias</th></tr></thead>
                <tbody>
                  {data.diary.meals.map(m => (
                    <tr key={m.meal}>
                      <td data-label="Refeição">{m.label}</td><td data-label="Registros">{m.entries}</td>
                      <td data-label="Usuários">{m.users}</td><td data-label="kcal médias">{fmt(m.avgKcal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {data.diary.topFoods.length > 0 && (
                <>
                  <h3 className="subsection-title">Alimentos mais registrados</h3>
                  <table className="resp-table" aria-label="Alimentos mais registrados">
                    <thead><tr><th scope="col">Alimento</th><th scope="col">Registros</th><th scope="col">Usuários</th></tr></thead>
                    <tbody>
                      {data.diary.topFoods.map(f => (
                        <tr key={f.name}><td data-label="Alimento">{f.name}</td><td data-label="Registros">{f.entries}</td><td data-label="Usuários">{f.users}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              {data.diary.barcodeMisses.length > 0 && (
                <>
                  <h3 className="subsection-title">Códigos de barras não encontrados</h3>
                  <table className="resp-table" aria-label="Códigos de barras não encontrados">
                    <thead><tr><th scope="col">Código</th><th scope="col">Usuários</th><th scope="col">Última vez</th></tr></thead>
                    <tbody>
                      {data.diary.barcodeMisses.map(b => (
                        <tr key={b.code}><td data-label="Código">{b.code}</td><td data-label="Usuários">{b.users}</td><td data-label="Última vez">{b.last}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              <p className="card-note">
                Os códigos não encontrados são produtos que o Open Food Facts não conhece: bons candidatos a entrar na base
                local. Registros "sem detalhe" (só os totais do dia) não entram aqui.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
