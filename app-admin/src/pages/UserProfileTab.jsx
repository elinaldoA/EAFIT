import EmptyState from '../components/EmptyState';
import UserClientCard from '../components/UserClientCard';
import UserWellbeingCard from '../components/UserWellbeingCard';
import UserFriendsCard from '../components/UserFriendsCard';
import UserAmbassadorCard from '../components/UserAmbassadorCard';
import UserTrainerInviteCard from '../components/UserTrainerInviteCard';
import UserAppDataCard from '../components/UserAppDataCard';
import { MEAL_LABELS } from '../lib/insights';
import { METAS, NIVEIS, badgeLabel, formatDate } from '../lib/userDetailHelpers';
import RequireArea from '../components/RequireArea';
import { useAdminAccess } from '../context/useAdminAccess';

export default function UserProfileTab({ userId, detail, form, setForm, busy, onSaveProfile, achievements, progressPhotos, weightLogs, waterLogs, proteinLogs = [], nutritionEntries = [], nutritionFoods = [], failed = {} }) {
  const seesHealth = useAdminAccess().can('users');
  // Consulta que falhou não é lista vazia.
  const empty = (key, icon, label) => (failed[key]
    ? <EmptyState icon="⚠️" label="Não foi possível carregar." />
    : <EmptyState icon={icon} label={label} />);
  return (
    <div className="stack">
      <form className="card form-grid" onSubmit={onSaveProfile}>
        <label className="field">
          <span className="field__label">Nome</span>
          <input className="input" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">E-mail (login)</span>
          <input className="input" type="email" autoComplete="off" value={form.email ?? ''} onChange={e => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Sobrenome</span>
          <input className="input" value={form.sobrenome} onChange={e => setForm({ ...form, sobrenome: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Apelido</span>
          <input className="input" value={form.apelido} onChange={e => setForm({ ...form, apelido: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Sexo</span>
          <select className="input" value={form.sexo} onChange={e => setForm({ ...form, sexo: e.target.value })}>
            <option value="">—</option>
            <option value="M">Masculino</option>
            <option value="F">Feminino</option>
          </select>
        </label>
        <label className="field">
          <span className="field__label">Idade</span>
          <input className="input" type="number" value={form.idade} onChange={e => setForm({ ...form, idade: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Peso (kg)</span>
          <input className="input" type="number" step="0.1" value={form.peso} onChange={e => setForm({ ...form, peso: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Altura (cm)</span>
          <input className="input" type="number" value={form.altura} onChange={e => setForm({ ...form, altura: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Peso alvo (kg)</span>
          <input className="input" type="number" step="0.1" value={form.pesoAlvo} onChange={e => setForm({ ...form, pesoAlvo: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Treinos por semana (meta)</span>
          <input className="input" type="number" min="1" max="7" placeholder="5 (padrão)" value={form.weeklyGoal} onChange={e => setForm({ ...form, weeklyGoal: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Meta de água (L por dia)</span>
          <input className="input" type="number" step="0.1" min="0" placeholder="calculada pelo peso" value={form.macroAgua} onChange={e => setForm({ ...form, macroAgua: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Objetivo</span>
          <select className="input" value={form.meta} onChange={e => setForm({ ...form, meta: e.target.value })}>
            {METAS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Nível</span>
          <select className="input" value={form.nivel} onChange={e => setForm({ ...form, nivel: e.target.value })}>
            {NIVEIS.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Onde treina</span>
          <select className="input" value={form.local} onChange={e => setForm({ ...form, local: e.target.value })}>
            <option value="academia">academia</option>
            <option value="condominio">condomínio</option>
            <option value="casa">casa</option>
          </select>
        </label>
        <div className="form-grid__actions">
          <RequireArea area="users" quiet><button className="btn btn--primary" type="submit" disabled={busy}>Salvar perfil</button></RequireArea>
        </div>
      </form>

      <UserAppDataCard detail={detail} />
      <UserAmbassadorCard userId={userId} />
      <UserTrainerInviteCard userId={userId} />
      <UserClientCard userId={userId} />
      {seesHealth && <UserWellbeingCard userId={userId} />}
      <UserFriendsCard userId={userId} />

      <section>
        <h2 className="section-title">Conquistas</h2>
        {achievements.length === 0 && empty('conquistas', '🏅', 'Nenhuma conquista desbloqueada ainda.')}
        {achievements.length > 0 && (
          <div className="actions-row">
            {achievements.map(a => (
              <span key={a.id} className="badge badge--ok" title={formatDate(a.unlocked_at)}>
                {badgeLabel(a.badge_id)}
              </span>
            ))}
          </div>
        )}
      </section>

      {seesHealth && (<>
        <section>
          <h2 className="section-title">Fotos de progresso</h2>
          {progressPhotos.length === 0 && empty('fotos', '📸', 'Sem fotos de progresso.')}
          {progressPhotos.length > 0 && (
            <div className="actions-row" style={{ flexWrap: 'wrap' }}>
              {progressPhotos.map(p => (
                <div key={p.id} style={{ width: 120 }}>
                  {p.image_data ? (
                    <img
                      src={p.image_data} alt={`Foto de progresso de ${p.photo_date}`}
                      style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 8 }}
                    />
                  ) : (
                    <div className="card" style={{ height: 120, display: 'grid', placeItems: 'center', fontSize: 12 }}>foto indisponível</div>
                  )}
                  <p className="user-detail__meta">{p.photo_date}</p>
                  {p.note && <p className="user-detail__meta">{p.note}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="section-title">Peso</h2>
          <table className="resp-table" aria-label="Peso">
            <thead><tr><th scope="col">Data</th><th scope="col">Peso (kg)</th></tr></thead>
            <tbody>
              {weightLogs.map(w => (
                <tr key={w.id}><td data-label="Data">{w.log_date}</td><td data-label="Peso (kg)">{w.weight}</td></tr>
              ))}
              {weightLogs.length === 0 && <tr><td colSpan={2}>{empty('peso', '⚖️', 'Sem registros.')}</td></tr>}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="section-title">Água</h2>
          <table className="resp-table" aria-label="Água">
            <thead><tr><th scope="col">Data</th><th scope="col">ml</th></tr></thead>
            <tbody>
              {waterLogs.map(w => (
                <tr key={w.id}><td data-label="Data">{w.log_date}</td><td data-label="ml">{w.amount_ml}</td></tr>
              ))}
              {waterLogs.length === 0 && <tr><td colSpan={2}>{empty('agua', '💧', 'Sem registros.')}</td></tr>}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="section-title">Nutrição</h2>
          <table className="resp-table" aria-label="Nutrição">
            <thead><tr><th scope="col">Data</th><th scope="col">Proteína (g)</th><th scope="col">kcal</th><th scope="col">Carbo (g)</th><th scope="col">Gordura (g)</th></tr></thead>
            <tbody>
              {proteinLogs.map(w => (
                <tr key={w.id}>
                  <td data-label="Data">{w.log_date}</td><td data-label="Proteína (g)">{w.amount_g}</td>
                  <td data-label="kcal">{w.kcal || '—'}</td><td data-label="Carbo (g)">{w.carbs_g || '—'}</td><td data-label="Gordura (g)">{w.fat_g || '—'}</td>
                </tr>
              ))}
              {proteinLogs.length === 0 && <tr><td colSpan={5}>{empty('proteina', '🍎', 'Sem registros.')}</td></tr>}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="section-title">Diário por refeição</h2>
          <table className="resp-table" aria-label="Diário por refeição">
            <thead><tr><th scope="col">Data</th><th scope="col">Refeição</th><th scope="col">Alimento</th><th scope="col">Proteína (g)</th><th scope="col">kcal</th></tr></thead>
            <tbody>
              {nutritionEntries.map(e => (
                <tr key={e.id}>
                  <td data-label="Data">{e.log_date}</td><td data-label="Refeição">{MEAL_LABELS[e.meal] || e.meal}</td>
                  <td data-label="Alimento">{e.name}</td><td data-label="Proteína (g)">{e.protein_g}</td><td data-label="kcal">{e.kcal}</td>
                </tr>
              ))}
              {nutritionEntries.length === 0 && <tr><td colSpan={5}>{empty('refeicoes', '🍽️', 'Sem registros por refeição.')}</td></tr>}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="section-title">Atalhos de alimentos próprios</h2>
          <table className="resp-table" aria-label="Atalhos de alimentos próprios">
            <thead><tr><th scope="col">Alimento</th><th scope="col">Proteína (g)</th><th scope="col">kcal</th><th scope="col">Carbo (g)</th><th scope="col">Gordura (g)</th></tr></thead>
            <tbody>
              {nutritionFoods.map(f => (
                <tr key={f.id}>
                  <td data-label="Alimento">{f.name}</td><td data-label="Proteína (g)">{f.protein_g}</td>
                  <td data-label="kcal">{f.kcal}</td><td data-label="Carbo (g)">{f.carbs_g}</td><td data-label="Gordura (g)">{f.fat_g}</td>
                </tr>
              ))}
              {nutritionFoods.length === 0 && <tr><td colSpan={5}>{empty('atalhos', '🏷️', 'Nenhum atalho próprio.')}</td></tr>}
            </tbody>
          </table>
        </section>
      </>)}
    </div>
  );
}
