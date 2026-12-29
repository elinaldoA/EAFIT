import { useState } from 'react';
import { useToast } from '../context/useToast';
import { updateClientProfile, friendlyTrainerError } from '../lib/trainer';

import { t } from '../lib/i18n';
import { ageError } from '../lib/profileValidation';
import IconText from '../components/IconText';
const GOALS = {
  massa: t('Ganho de massa'), forca: t('Aumento de força'), emagrecer: t('Emagrecimento'),
  definicao: t('Definição muscular'), saude: t('Saúde e bem-estar'), resistencia: t('Resistência / Condicionamento'),
};
const LEVELS = { iniciante: t('Iniciante'), intermediario: t('Intermediário'), avancado: t('Avançado') };
const WEEKLY = [1, 2, 3, 4, 5, 6, 7];
const PHONE_OK = /^[0-9+() .-]{0,20}$/;
const num = v => (v === undefined || v === null ? '' : String(v).replace('.', ','));

// O personal corrige o cadastro do aluno vinculado. O e-mail de login é só leitura.
export default function ClientProfileEdit({ clientId, profile, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({
    nome: profile.name || '', sexo: profile.sexo || '', peso: num(profile.peso), pesoAlvo: num(profile.pesoAlvo),
    altura: num(profile.altura), idade: num(profile.idade), meta: profile.meta || '', nivel: profile.nivel || '',
    weeklyGoal: profile.weeklyGoal ? String(profile.weeklyGoal) : '',
    lesoes: profile.lesoes || '', restricoes: profile.restricoes || '',
    emergenciaNome: profile.emergenciaNome || '', emergenciaTel: profile.emergenciaTel || '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Sem a autorização de saúde o personal não vê nem altera lesões e restrições.
  const healthShared = profile.healthShared !== false;
  const set = k => e => setF(p => ({ ...p, [k]: e.target.value }));

  async function handleSave() {
    if (!f.nome.trim()) { setError(t('Informe o nome do aluno.')); return; }
    // Só cobra a idade que o personal mudou: cadastro antigo fora da faixa não trava os outros campos.
    if (f.idade.trim() && f.idade !== num(profile.idade) && ageError(f.idade)) { setError(ageError(f.idade)); return; }
    if (!PHONE_OK.test(f.emergenciaTel.trim())) { setError(t('Telefone de emergência: use só números, +, parênteses, espaço, ponto ou traço (até 20).')); return; }
    setBusy(true); setError('');
    try {
      const { lesoes, restricoes, ...rest } = f;
      await updateClientProfile(clientId, {
        ...rest, nome: f.nome.trim(),
        ...(healthShared ? { lesoes: lesoes.trim(), restricoes: restricoes.trim() } : {}),
        emergenciaNome: f.emergenciaNome.trim(), emergenciaTel: f.emergenciaTel.trim(),
      });
      toast(t('✅ Dados do aluno atualizados'));
      onSaved?.();
    } catch (err) {
      setError(friendlyTrainerError(err));
    } finally {
      setBusy(false);
    }
  }

  const text = (k, label, props = {}) => (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={`cp-${k}`}>{label}</label>
      <input id={`cp-${k}`} className="input input--sm" value={f[k]} onChange={set(k)} {...props} />
    </div>
  );
  const area = (k, label, props = {}) => (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={`cp-${k}`}>{label}</label>
      <textarea id={`cp-${k}`} className="input input--sm" rows={2} value={f[k]} onChange={set(k)} {...props} />
    </div>
  );
  const select = (k, label, options) => (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={`cp-${k}`}>{label}</label>
      <select id={`cp-${k}`} className="input input--sm" value={f[k]} onChange={set(k)}>
        <option value="">{t('Não informado')}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );

  return (
    <div className="dash-card">
      <div className="dash-card__title"><IconText>{t('✏️ Dados do aluno')}</IconText></div>
      <p className="profile-field__hint m-0">{t('Você pode corrigir o cadastro do aluno. O e-mail de login só o próprio aluno troca.')}</p>
      {text('nome', t('Nome'), { maxLength: 80 })}
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="cp-email">{t('E-mail')}</label>
        <input id="cp-email" className="input input--sm" type="email" value={profile.email || ''} readOnly />
      </div>
      {select('sexo', t('Sexo biológico'), [['M', t('Masculino')], ['F', t('Feminino')]])}
      {text('peso', t('Peso (kg)'), { inputMode: 'decimal' })}
      {text('pesoAlvo', t('Peso alvo (kg)'), { inputMode: 'decimal' })}
      {text('altura', t('Altura (cm)'), { inputMode: 'decimal' })}
      {text('idade', t('Idade'), { inputMode: 'numeric' })}
      {select('meta', t('Objetivo'), Object.entries(GOALS))}
      {select('nivel', t('Nível'), Object.entries(LEVELS))}
      {select('weeklyGoal', t('Treinos por semana (meta)'), WEEKLY.map(n => [String(n), String(n)]))}
      <p className="profile-field__label m-0">{t('Saúde e emergência')}</p>
      {healthShared && area('lesoes', t('Lesões'), { maxLength: 200, placeholder: t('Ex.: joelho direito (menisco)') })}
      {healthShared && area('restricoes', t('Restrições'), { maxLength: 200, placeholder: t('Ex.: evitar impacto, hipertensão') })}
      {text('emergenciaNome', t('Contato de emergência'), { maxLength: 80 })}
      {text('emergenciaTel', t('Telefone do contato'), { type: 'tel', inputMode: 'tel', maxLength: 20 })}
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
      <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={handleSave}>{busy ? t('Salvando…') : t('Salvar dados')}</button>
    </div>
  );
}
