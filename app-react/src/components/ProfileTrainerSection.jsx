import { useEffect, useRef, useState } from 'react';
import { fetchMyThread, markMessagesRead, sendReply, friendlyReplyError } from '../lib/trainerMessages';
import ChatThread from './ChatThread';
import MyAppointments from './MyAppointments';
import MyCharges from './MyCharges';
import { fetchSharePhotos, setSharePhotos } from '../lib/trainerPhotos';
import { fetchShareNutrition, setShareNutrition } from '../lib/trainerNutrition';
import { fetchShareHealth, setShareHealth } from '../lib/trainerHealth';
import HealthShareConsent from './HealthShareConsent';
import { fetchMyGoals } from '../lib/trainerInsights';
import {
  normalizeTrainerCode, friendlyTrainerError, fetchMyTrainer, linkTrainer, unlinkTrainer,
} from '../lib/trainer';

import { useDeferredRemoval } from '../lib/useDeferredRemoval';
import { t, decimal } from '../lib/i18n';
// Perfil → Meu personal: o aluno entra com o código do personal (autorizando o
// acompanhamento) ou encerra o vínculo quando quiser.
export default function ProfileTrainerSection({ toast, onChange }) {
  const [trainer, setTrainer] = useState(undefined); // undefined = carregando, null = sem personal
  const [code, setCode] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [goals, setGoals] = useState(null);
  const [sharePhotos, setShare] = useState(false);
  const [shareFood, setShareFood] = useState(false);
  const foodTouched = useRef(false);
  const [shareHealth, setHealth] = useState(false);
  const healthTouched = useRef(false);
  const [agreeHealth, setAgreeHealth] = useState(false);
  // A leitura do servidor pode chegar depois do primeiro toque: não sobrescreve a escolha.
  const shareTouched = useRef(false);
  const removal = useDeferredRemoval();

  useEffect(() => {
    let active = true;
    fetchMyTrainer()
      .then(tr => { if (active) { setTrainer(tr); onChange?.(tr); } })
      .catch(err => { console.error('fetchMyTrainer:', err); if (active) setTrainer(null); });
    return () => { active = false; };
  }, [onChange]);

  async function handleLink() {
    const c = normalizeTrainerCode(code);
    if (c.length < 4) { setError(t('Digite o código do seu personal.')); return; }
    setBusy(true); setError('');
    try {
      await linkTrainer(c);
      // Falhou: nada é compartilhado e o app pergunta de novo depois.
      await setShareHealth(agreeHealth).catch(err => console.error('setShareHealth:', err));
      healthTouched.current = true; setHealth(agreeHealth);
      setCode(''); setAgree(false); setAgreeHealth(false);
      const tr = await fetchMyTrainer();
      setTrainer(tr); onChange?.(tr);
      toast(t('🤝 Vinculado ao seu personal'));
    } catch (err) {
      setError(friendlyTrainerError(err));
    } finally {
      setBusy(false);
    }
  }

  // O aluno deixa de ver o personal na hora; o vínculo só é encerrado no servidor
  // em 6s (ou ao sair da tela), a não ser que desfaça. Antes o personal já deixa
  // de ver os dados do aluno ao ser encerrado, e rever o vínculo exigiria o código dele.
  function handleUnlink() {
    const previous = trainer;
    setTrainer(null); onChange?.(null);
    removal.schedule('unlink', async () => {
      try {
        await unlinkTrainer();
      } catch {
        toast(t('❌ Não foi possível encerrar agora'));
        setTrainer(previous); onChange?.(previous);
      }
    });
    toast(t('Vínculo encerrado'), 6000, {
      action: {
        label: t('Desfazer'),
        onClick: () => { removal.undo('unlink'); setTrainer(previous); onChange?.(previous); },
      },
    });
  }

  // histórico de recados do personal; abrir esta seção marca tudo como lido
  useEffect(() => {
    if (!trainer) return undefined;
    let active = true;
    markMessagesRead().catch(() => { /* migration pendente */ });
    fetchSharePhotos().then(v => { if (active && !shareTouched.current) setShare(v); }).catch(() => { /* migration pendente */ });
    fetchShareNutrition().then(v => { if (active && !foodTouched.current) setShareFood(v); }).catch(() => { /* migration pendente */ });
    fetchShareHealth().then(v => { if (active && !healthTouched.current) setHealth(v === true); }).catch(() => { /* migration pendente */ });
    fetchMyGoals().then(g => { if (active) setGoals(g); }).catch(() => { /* sem metas */ });
    return () => { active = false; };
  }, [trainer]);

  async function handleShareHealth(next) {
    healthTouched.current = true;
    setHealth(next);
    try { await setShareHealth(next); toast(next ? t('🩺 Dados de saúde compartilhados com seu personal') : t('Os dados de saúde deixaram de ser compartilhados')); }
    catch { setHealth(!next); toast(t('❌ Não foi possível salvar')); }
  }

  async function handleSharePhotos(next) {
    shareTouched.current = true;
    setShare(next);
    try { await setSharePhotos(next); toast(next ? t('📸 Fotos compartilhadas com seu personal') : t('Fotos deixaram de ser compartilhadas')); }
    catch (err) {
      setShare(!next);
      toast(String(err?.message || '').includes('minor_not_allowed')
        ? t('Menores de 18 anos não podem compartilhar fotos.')
        : t('❌ Não foi possível salvar'));
    }
  }

  async function handleShareFood(next) {
    foodTouched.current = true;
    setShareFood(next);
    try { await setShareNutrition(next); toast(next ? t('🍽️ Alimentação compartilhada com seu personal') : t('A alimentação deixou de ser compartilhada')); }
    catch { setShareFood(!next); toast(t('❌ Não foi possível salvar')); }
  }

  if (trainer === undefined) return <p className="profile-field__hint">{t('Carregando…')}</p>;

  if (trainer) {
    return (
      <>
        <p className="profile-field__hint">
          {t('Você é aluno de')} <strong>{trainer.name}</strong>{t('. Ele acompanha seus treinos e cargas; peso, medidas, check-ins e dores só se você compartilhar os dados de saúde. Você pode encerrar o vínculo quando quiser.')}
        </p>
        {goals && (
          <div className="personal-goals">
            <span className="profile-field__label">{t('🎯 Metas do seu personal')}</span>
            <p>
              {[goals.weekly && (goals.weekly === 1 ? t('1 treino por semana') : t('{weekly} treinos por semana', { weekly: goals.weekly })), goals.weight && t('peso alvo {v1} kg', { v1: decimal(goals.weight) })].filter(Boolean).join(' · ')}
            </p>
            {goals.note && <small>{goals.note}</small>}
          </div>
        )}
        <MyAppointments />
        <MyCharges />
        <HealthShareConsent checked={shareHealth} onChange={handleShareHealth} />
        <label className="trainer-consent">
          <input type="checkbox" checked={sharePhotos} onChange={e => handleSharePhotos(e.target.checked)} />
          <span><strong>{t('Compartilhar minhas fotos de evolução')}</strong><br />{t('Seu personal passa a ver as fotos que você já tirou e as próximas. Desligado por padrão; você desliga quando quiser.')}</span>
        </label>
        <label className="trainer-consent">
          <input type="checkbox" checked={shareFood} onChange={e => handleShareFood(e.target.checked)} />
          <span><strong>{t('Compartilhar minha alimentação')}</strong><br />{t('Seu personal passa a ver suas metas, os totais dos últimos 14 dias e os alimentos dos últimos 3 dias. Desligado por padrão; você desliga quando quiser.')}</span>
        </label>
        <div className="personal-history">
          <span className="profile-field__label">{t('Conversa com o personal')}</span>
          <ChatThread me="client" load={fetchMyThread} send={sendReply} onError={friendlyReplyError} placeholder={t('Responda ao seu personal…')} />
        </div>
        <button type="button" className="btn btn--outline btn--full" disabled={busy} onClick={handleUnlink}>{t('Encerrar vínculo')}</button>
      </>
    );
  }

  return (
    <>
      <p className="profile-field__hint">{t('Tem um personal trainer? Digite o código que ele te passou para ele acompanhar a sua evolução.')}</p>
      <div className="profile-field">
        <label className="profile-field__label" htmlFor="trainerCode">{t('Código do personal')}</label>
        <input
          id="trainerCode" className="input input--sm" placeholder={t('Ex: P1A2B3')} maxLength={12} autoCapitalize="characters"
          value={code} onChange={e => setCode(e.target.value)}
        />
      </div>
      <label className="trainer-consent">
        <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} />
        <span>{t('Autorizando, seu personal passa a ver seu nome, e-mail, dados do perfil, contato de emergência, treinos e cargas. Também pode montar treinos, definir metas, enviar recados e registrar um contato de emergência. Peso, medidas, check-ins, relatos de dor e outras informações de saúde só são compartilhados se você marcar a opção abaixo. Você pode encerrar o vínculo quando quiser em Perfil → Meu personal.')}</span>
      </label>
      <HealthShareConsent checked={agreeHealth} onChange={setAgreeHealth} />
      {error && <p className="profile-field__hint text-error" role="alert">{error}</p>}
      <button type="button" className="btn btn--primary btn--full" disabled={busy || !agree || !code.trim()} onClick={handleLink}>
        {busy ? t('Vinculando…') : t('Vincular ao personal')}
      </button>
    </>
  );
}
