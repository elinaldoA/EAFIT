import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import { generatePlan } from '../data/workoutTemplates';
import { seedGeneratedPlan } from '../lib/workoutPlans';
import { upsertWeightLog } from '../lib/weightLog';
import { enqueue } from '../lib/syncQueue';
import { todayDate } from '../data/treinoData';
import logoMark from '../assets/app-icon.webp';
import { trackEvent } from '../lib/tracking';
import { heightToCm, bodyErrors, cleanName, unusualBmi, BODY_LIMITS, NAME_MAX } from '../lib/profileValidation';
import { firstNameFromAccount } from '../lib/namePrompt';
import { invalidProps, focusFirstError } from '../lib/fieldErrors';
import FieldError from './FieldError';
import { markWelcomeWorkout, clearWelcomeWorkout } from '../lib/welcomeWorkout';
import { markTutorialSeen, unmarkTutorialSeen, hasSeenTutorial } from '../lib/tutorial';
import { unreleasedSportNotice } from '../lib/sportModule';
import SportPicker from './SportPicker';
import TrainingLimitsFields from './TrainingLimitsFields';
import OnboardingGoalStep from './OnboardingGoalStep';
import { hasGoalStep, goalProfileFields } from '../lib/onboardingGoals';
import { writeStepGoal } from '../modules/caminhada/walks';
import { useSportModule } from '../hooks/useSportModule';
import { preferredSport, clearSportPref } from '../lib/sportPreference';

import { loadOnboardingDraft, saveOnboardingDraft, clearOnboardingDraft } from '../lib/onboardingDraft';
import { visibleInvite, fetchInviteName, invitedSkipsPlanStep } from '../lib/trainerInvite';

import { t, decimal } from '../lib/i18n';
import { isNetworkError } from '../lib/authErrors';
import Wordmark from './Wordmark';
import LogoMark from './LogoMark';
// Na ordem da tela: o foco vai para o primeiro com erro.
const FIELD_IDS = { nome: 'onbNome', sexo: 'onbSexo', idade: 'onbIdade', peso: 'onbPeso', altura: 'onbAltura', nivel: 'onbNivel' };

// Campos validados em cada passo. Esporte sem plano de musculação (ex.: EAFIT
// Run) não tem o passo "Seu treino": o nível vai para o passo do corpo.
const STEP_FIELDS = {
  plan: [['nome'], ['sexo', 'idade', 'peso', 'altura'], ['nivel']],
  noPlan: [['nome'], ['sexo', 'idade', 'peso', 'altura', 'nivel']],
  // Corrida e Caminhada: o passo "Seu objetivo" é opcional (nada a validar).
  goal: [['nome'], ['sexo', 'idade', 'peso', 'altura', 'nivel'], []],
};

export default function OnboardingScreen() {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  // Respostas de uma tentativa anterior (fechou o app no meio): lidas uma vez.
  const [draft] = useState(() => loadOnboardingDraft(user?.id));
  // Chegou convidado por um personal: o convite fica guardado (lib/trainerInvite.js)
  // e é perguntado ao fim do cadastro; aqui só lembra quem convidou.
  const [inviteCode] = useState(() => visibleInvite(user));
  const [inviter, setInviter] = useState('');
  useEffect(() => {
    if (!inviteCode) return undefined;
    let active = true;
    fetchInviteName(inviteCode).then(name => { if (active && name) setInviter(name); }).catch(() => { /* sem aviso */ });
    return () => { active = false; };
  }, [inviteCode]);
  // Como o app chama a pessoa (topo das telas, treinador por voz, e-mails); sem
  // ele, o topo mostrava o e-mail.
  const [nome, setNome] = useState(() => draft?.nome ?? firstNameFromAccount(user?.user_metadata));
  const [sexo, setSexo] = useState(draft?.sexo ?? '');
  const [idade, setIdade] = useState(draft?.idade ?? '');
  const [peso, setPeso] = useState(draft?.peso ?? '');
  const [altura, setAltura] = useState(draft?.altura ?? '');
  const [meta, setMeta] = useState(draft?.meta ?? 'massa');
  // Sem nível pré-marcado: quem é iniciante e não olha recebia um plano pesado demais.
  const [nivel, setNivel] = useState(draft?.nivel ?? '');
  const [local, setLocal] = useState(draft?.local ?? 'academia');
  const [diasSemana, setDiasSemana] = useState(draft?.diasSemana ?? '');
  const [limitacoes, setLimitacoes] = useState(draft?.limitacoes ?? []);
  const [temBarra, setTemBarra] = useState(draft?.temBarra ?? false);
  // Passo "Seu objetivo" (Corrida e Caminhada): objetivo, dias por semana e meta de passos.
  const [runGoal, setRunGoal] = useState(draft?.runGoal ?? '');
  const [diasObj, setDiasObj] = useState(draft?.diasObj ?? '');
  const [stepGoal, setStepGoal] = useState(draft?.stepGoal ?? '');
  // Esporte = versão do app (modules/registry.js); só pergunta com mais de um liberado.
  // A pergunta de esporte só existe com o módulo liberado para todos (`released`);
  // antes disso o cadastro é só de musculação, como sempre foi.
  const { module: sport, available, released: sports } = useSportModule();
  // Vem marcado o esporte do link de divulgação (?esporte=corrida,
  // lib/sportPreference.js) ou, sem link, o padrão do app. Antes nada vinha
  // marcado e 2 de 4 pessoas que chegaram ao botão travaram em "Escolha o seu
  // esporte" depois de preencher o resto (dez/2026); trocar continua a um toque.
  const [picked, setPicked] = useState(() => { const pref = draft?.picked || preferredSport(); return sports.some(m => m.id === pref) ? pref : sport.id; });
  const sportNotice = unreleasedSportNotice(sports);
  const choosing = sports.length > 1;
  const esporte = choosing ? (sports.some(m => m.id === picked) ? picked : '') : sport.id;
  function pickSport(id) {
    setPicked(id);
    trackEvent('onboarding', `esporte_${id}`);
  }
  // Módulo sem plano de musculação (ex.: EAFIT Run): sem objetivo, local nem treino gerado.
  const usesPlan = available.find(m => m.id === esporte)?.workoutPlan !== false && !invitedSkipsPlanStep(inviteCode);
  const hasGoal = !usesPlan && hasGoalStep(esporte);
  const stepFields = usesPlan ? STEP_FIELDS.plan : hasGoal ? STEP_FIELDS.goal : STEP_FIELDS.noPlan;
  const total = stepFields.length;
  const [step, setStep] = useState(() => Math.min(draft?.step || 0, total - 1));
  const last = step >= total - 1;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Erros por campo, mostrados junto de cada um. Mexer no campo apaga o erro dele.
  const [errors, setErrors] = useState({});
  const clearError = field => setErrors(e => (e[field] ? { ...e, [field]: undefined } : e));
  // Plano já semeado nesta tela: se só o salvamento do perfil falhar, tentar
  // de novo não cria um segundo plano.
  const seeded = useRef(false);
  const titleRef = useRef(null);
  const mounted = useRef(false);
  // Erro achado em outro passo: o foco vai para o campo depois de a tela trocar.
  const focusErrors = useRef(null);

  // Rascunho: a cada resposta nova, guarda no aparelho (limpo ao concluir).
  useEffect(() => {
    saveOnboardingDraft(user?.id, { nome, sexo, idade, peso, altura, meta, nivel, local, temBarra, diasSemana, limitacoes, picked, runGoal, diasObj, stepGoal, step });
  }, [user?.id, nome, sexo, idade, peso, altura, meta, nivel, local, temBarra, diasSemana, limitacoes, picked, runGoal, diasObj, stepGoal, step]);

  // Teclado aberto no celular: o navegador não encolhe a tela, só cobre a parte de baixo.
  // Mede quanto e sobe a barra de ações (CSS --onb-kb) para Voltar/Continuar nunca ficarem escondidos.
  const screenRef = useRef(null);
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const el = screenRef.current;
    if (!vv || !el) return undefined;
    const update = () => el.style.setProperty('--onb-kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, []);

  // Métrica do painel: até onde cada pessoa chega no preenchimento.
  useEffect(() => { trackEvent('onboarding', 'view'); }, []);
  useEffect(() => {
    Object.entries({ nome, sexo, idade, peso, altura, nivel }).forEach(([field, value]) => {
      if (value) trackEvent('onboarding', field);
    });
  }, [nome, sexo, idade, peso, altura, nivel]);

  // Trocou de passo: foca o primeiro erro (se veio de um envio) ou o título do passo.
  useEffect(() => {
    if (focusErrors.current) {
      focusFirstError(focusErrors.current, FIELD_IDS);
      focusErrors.current = null;
    } else if (mounted.current) {
      titleRef.current?.focus();
    }
    mounted.current = true;
  }, [step]);

  // Erros de todos os campos (alturaCm já em centímetros).
  function allErrors(alturaCm) {
    return {
      ...(!cleanName(nome) && { nome: t('Diga como podemos te chamar.') }),
      ...bodyErrors({ sexo, idade, peso, altura: alturaCm }, { onboarding: true }),
      ...(!nivel && { nivel: t('Escolha o seu nível de experiência.') }),
    };
  }

  function goNext() {
    const alturaCm = heightToCm(altura);
    if (alturaCm !== altura) setAltura(alturaCm);
    const found = allErrors(alturaCm);
    const own = Object.fromEntries(Object.entries(found).filter(([field]) => stepFields[step].includes(field)));
    const fields = Object.keys(own);
    const noSport = step === 0 && !esporte;
    setErrors(own);
    if (noSport) {
      trackEvent('onboarding', 'erro_esporte');
      setMsg(t('Escolha o seu esporte para continuar.'));
    } else {
      setMsg('');
    }
    fields.forEach(field => trackEvent('onboarding', `erro_${field}`));
    if (fields.length) focusFirstError(own, FIELD_IDS);
    if (fields.length || noSport) return;
    trackEvent('onboarding', `passo_${step + 2}`);
    setStep(step + 1);
  }

  function goBack() {
    setMsg('');
    setErrors({});
    setStep(Math.max(0, step - 1));
  }

  async function handleSubmit(skipGoal = false) {
    trackEvent('onboarding', 'submit');
    // Arredonda: "5e1" ou 28,6 do campo numérico não viram idade quebrada.
    const idadeNum = Math.round(Number(idade));
    const pesoNum = parseFloat(peso);
    // Quem digita em metros (1,78) não deve travar: vira centímetros.
    const alturaCm = heightToCm(altura);
    if (alturaCm !== altura) setAltura(alturaCm);
    const alturaNum = parseFloat(alturaCm);

    if (!esporte) {
      trackEvent('onboarding', 'erro_esporte');
      setMsg(t('Escolha o seu esporte para continuar.'));
      setStep(0);
      return;
    }

    // Confere tudo de novo: se algo ficou inválido num passo anterior, volta a ele.
    const found = allErrors(alturaCm);
    const fields = Object.keys(found);
    if (fields.length) {
      const target = stepFields.findIndex(group => group.some(f => found[f]));
      const own = Object.fromEntries(Object.entries(found).filter(([field]) => stepFields[target].includes(field)));
      fields.forEach(field => trackEvent('onboarding', `erro_${field}`));
      setErrors(own);
      setMsg('');
      if (target === step) {
        focusFirstError(own, FIELD_IDS);
      } else {
        focusErrors.current = own;
        setStep(target);
      }
      return;
    }
    setErrors({});

    setBusy(true);
    setMsg('');
    let marked = false;
    let tutorialWasSeen = false;
    // Corrida e Caminhada: o cartão final (FirstSportWelcome) leva à primeira gravação.
    const welcomeSport = !usesPlan && hasGoalStep(esporte);
    try {
      // Semeia o plano ANTES de salvar o perfil: assim que o perfil grava
      // `peso`, o App.jsx desmonta esta tela e monta o WorkoutProvider, que
      // busca o plano ativo imediatamente. Se o perfil fosse salvo primeiro,
      // essa busca corre em paralelo com a criação do plano personalizado e
      // pode disparar o fallback de plano padrão antes dele existir,
      // gerando dois planos ativos.
      // `seeded` guarda a assinatura das respostas do plano já semeado: se a
      // pessoa editar algo depois de uma falha no perfil, semeia de novo em vez
      // de reaproveitar o plano velho.
      const signature = JSON.stringify([sexo, idadeNum, pesoNum, alturaNum, meta, nivel, local, temBarra, diasSemana, limitacoes]);
      if (usesPlan && seeded.current !== signature) {
        const generatedDays = await generatePlan({ sexo, idade: idadeNum, peso: pesoNum, altura: alturaNum, meta, nivel, local, diasSemana, limitacoes, ...(local === 'casa' && temBarra && { temBarra }) });
        await seedGeneratedPlan(user.id, generatedDays);
        seeded.current = signature;
      }

      // Antes de salvar o perfil, que já troca de tela: o cartão do primeiro
      // treino entra no lugar do tour. Se o perfil falhar, as marcas são desfeitas
      // (o onboarding não conta como concluído).
      if (usesPlan) {
        tutorialWasSeen = hasSeenTutorial('aluno', user.id);
        markWelcomeWorkout(user.id);
        markTutorialSeen('aluno', user.id);
        marked = true;
      } else if (welcomeSport) {
        markWelcomeWorkout(user.id);
        marked = true;
      }

      // Objetivo, dias e nível da Corrida/Caminhada (só campos que a conta já tem); pulado = nada.
      const goalFields = welcomeSport && !skipGoal ? goalProfileFields({ esporte, nivel, runGoal, days: diasObj, today: todayDate() }) : {};
      const { error } = await updateProfile({ nome: cleanName(nome), sexo, idade: idadeNum, peso: pesoNum, altura: alturaNum, meta, nivel, local, ...(local === 'casa' && temBarra && { temBarra }), esporte, diasSemana, limitacoes, ...(diasSemana && { weeklyGoal: diasSemana }), ...goalFields });
      if (error) throw error;
      marked = false;
      if (welcomeSport && !skipGoal && esporte === 'caminhada' && stepGoal) writeStepGoal(stepGoal);
      clearOnboardingDraft(user.id);
      // O peso do cadastro é o primeiro ponto do gráfico da Evolução (antes ia só
      // para o perfil, e a aba Corpo dizia "Nenhum peso registrado" para quem tinha
      // acabado de informar). Sem esperar: a tela já está saindo; sem rede, vai pela fila.
      const today = todayDate();
      upsertWeightLog(user.id, today, pesoNum).catch(() => enqueue('weight_log', { userId: user.id, date: today, peso: pesoNum }));
      trackEvent('onboarding', 'done');
      // Link de um módulo que ainda não abriu: a preferência fica guardada para valer na abertura.
      if (!sportNotice) clearSportPref();
    } catch (err) {
      if (marked) {
        clearWelcomeWorkout(user.id);
        if (usesPlan && !tutorialWasSeen) unmarkTutorialSeen('aluno', user.id);
      }
      trackEvent('onboarding', 'erro_plano');
      console.error('onboarding:', err);
      if (isNetworkError(err)) {
        setMsg(t('⚠️ Sem conexão com a internet. Seus dados continuam preenchidos — é só tocar de novo quando voltar a conexão.'));
        toast(t('⚠️ Sem conexão com a internet'));
      } else {
        setMsg(t('⚠️ Não foi possível gerar seu plano — tente novamente.'));
        toast(t('⚠️ Erro ao criar seu plano personalizado'));
      }
    } finally {
      setBusy(false);
    }
  }

  const titles = usesPlan ? [t('Sobre você'), t('Seu corpo'), t('Seu treino')]
    : hasGoal ? [t('Sobre você'), t('Seu corpo'), t('Seu objetivo')] : [t('Sobre você'), t('Seu corpo')];
  const bmi = unusualBmi(peso, altura);
  const nivelField = (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={FIELD_IDS.nivel}>{t('Nível de experiência')}</label>
      <select id={FIELD_IDS.nivel} className="input" value={nivel} {...invalidProps(FIELD_IDS.nivel, errors.nivel)} onChange={e => { setNivel(e.target.value); clearError('nivel'); }}>
        <option value="" disabled>{t('Selecione')}</option>
        <option value="iniciante">{t('Iniciante')}</option>
        <option value="intermediario">{t('Intermediário')}</option>
        <option value="avancado">{t('Avançado')}</option>
      </select>
      <FieldError id={FIELD_IDS.nivel} message={errors.nivel} />
    </div>
  );

  return (
    <div className="auth-screen" ref={screenRef}>
      <div className="auth-inner">
        <div className="auth-logo">
          <LogoMark className="auth-logo__icon" src={logoMark} alt="EAFIT" />
          <div className="auth-logo__name"><Wordmark /></div>
          <p className="auth-logo__tagline">{usesPlan ? t('Vamos montar seu treino personalizado') : t('Conte um pouco sobre você')}</p>
          {inviter && <p className="auth-invite" role="status">{t('🤝 {name} convidou você. Termine o cadastro para autorizar o acompanhamento.', { name: inviter })}</p>}
          {draft && <p className="auth-invite" role="status">{t('Retomamos suas respostas de onde você parou.')}</p>}
        </div>
        <form className="auth-form" onSubmit={e => { e.preventDefault(); if (last) handleSubmit(); else goNext(); }} noValidate>
          <div className="onb-progress">
            <div className="onb-progress__bar" aria-hidden="true"><i style={{ width: `${((step + 1) / total) * 100}%` }} /></div>
            <p className="onb-progress__label" aria-live="polite">{t('Passo {n} de {total}', { n: step + 1, total })}</p>
          </div>
          <h2 className="onb-step__title" ref={titleRef} tabIndex={-1}>{titles[step]}</h2>
          {step === 0 && (
            <>
              {sportNotice && <p className="auth-invite" role="status">{sportNotice}</p>}
              <SportPicker id="onbSport" value={esporte} onChange={pickSport} modules={sports} />
              <div className="profile-field">
                <label className="profile-field__label" htmlFor={FIELD_IDS.nome}>{t('Como podemos te chamar?')}</label>
                <input
                  type="text" id={FIELD_IDS.nome} className="input" placeholder={t('Seu primeiro nome')}
                  autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" maxLength={NAME_MAX}
                  value={nome} {...invalidProps(FIELD_IDS.nome, errors.nome)}
                  onChange={e => { setNome(e.target.value); clearError('nome'); }}
                />
                <FieldError id={FIELD_IDS.nome} message={errors.nome} />
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p className="onb-why">{t('Usamos sexo, idade e peso só para calcular suas calorias, água e ritmo com mais precisão.')}</p>
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbSexo">{t('Sexo biológico')}</label>
                <select id="onbSexo" className="input" value={sexo} {...invalidProps(FIELD_IDS.sexo, errors.sexo)} onChange={e => { setSexo(e.target.value); clearError('sexo'); }}>
                  <option value="" disabled>{t('Selecione')}</option>
                  <option value="M">{t('Masculino')}</option>
                  <option value="F">{t('Feminino')}</option>
                </select>
                <FieldError id={FIELD_IDS.sexo} message={errors.sexo} />
              </div>
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbIdade">{t('Idade')}</label>
                <input
                  type="number" id="onbIdade" inputMode="numeric" enterKeyHint="next" className="input" placeholder={t('Ex: 28')}
                  min={BODY_LIMITS.idade[0]} max={BODY_LIMITS.idade[1]} value={idade} {...invalidProps(FIELD_IDS.idade, errors.idade)}
                  onChange={e => { setIdade(e.target.value); clearError('idade'); }}
                />
                <FieldError id={FIELD_IDS.idade} message={errors.idade} />
              </div>
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbPeso">{t('Peso (kg)')}</label>
                <input
                  type="number" id="onbPeso" inputMode="decimal" enterKeyHint="next" className="input" placeholder={t('Ex: 85')}
                  min={BODY_LIMITS.peso[0]} max={BODY_LIMITS.peso[1]} step="0.1" value={peso} {...invalidProps(FIELD_IDS.peso, errors.peso)}
                  onChange={e => { setPeso(e.target.value); clearError('peso'); }}
                />
                <FieldError id={FIELD_IDS.peso} message={errors.peso} />
              </div>
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbAltura">{t('Altura (cm)')}</label>
                <input
                  type="number" id="onbAltura" inputMode="numeric" enterKeyHint={last ? 'go' : 'next'} className="input" placeholder={t('Ex: 178')}
                  min={BODY_LIMITS.altura[0]} max={BODY_LIMITS.altura[1]} value={altura} {...invalidProps(FIELD_IDS.altura, errors.altura)}
                  onChange={e => { setAltura(e.target.value); clearError('altura'); }}
                  onBlur={e => setAltura(heightToCm(e.target.value))}
                />
                <FieldError id={FIELD_IDS.altura} message={errors.altura} />
              </div>
              {bmi && <p className="profile-field__hint onb-warn" role="status">{t('Esses valores dão um IMC de {imc}, fora do comum. Confira o peso e a altura; se estiverem certos, é só continuar.', { imc: decimal(bmi) })}</p>}
              {!usesPlan && nivelField}
            </>
          )}
          {step === 2 && usesPlan && (
            <>
              <p className="onb-why">{t('Só o nível é obrigatório. O resto é opcional: se pular, o app sugere e você ajusta depois no Perfil.')}</p>
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbMeta">{t('Objetivo principal')}</label>
                <select id="onbMeta" className="input" value={meta} onChange={e => setMeta(e.target.value)}>
                  <option value="massa">{t('Ganho de massa')}</option>
                  <option value="forca">{t('Aumento de força')}</option>
                  <option value="emagrecer">{t('Emagrecimento')}</option>
                  <option value="definicao">{t('Definição muscular')}</option>
                  <option value="saude">{t('Saúde e bem-estar')}</option>
                  <option value="resistencia">{t('Resistência / Condicionamento')}</option>
                </select>
              </div>
              {nivelField}
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="onbLocal">{t('Onde você treina')}</label>
                <select id="onbLocal" className="input" value={local} onChange={e => setLocal(e.target.value)}>
                  <option value="academia">{t('Academia')}</option>
                  <option value="condominio">{t('Academia do condomínio')}</option>
                  <option value="casa">{t('Em casa')}</option>
                </select>
              </div>
              <TrainingLimitsFields
                idPrefix="onb"
                local={local} temBarra={temBarra} setTemBarra={setTemBarra}
                diasSemana={diasSemana} setDiasSemana={setDiasSemana} limitacoes={limitacoes} setLimitacoes={setLimitacoes}
              />
            </>
          )}
          {step === 2 && hasGoal && (
            <>
              <OnboardingGoalStep
                esporte={esporte} nivel={nivel} runGoal={runGoal} setRunGoal={setRunGoal}
                days={diasObj} setDays={setDiasObj} stepGoal={stepGoal} setStepGoal={setStepGoal}
              />
              <button type="button" className="auth-form__link" disabled={busy} onClick={() => handleSubmit(true)}>{t('Pular e começar')}</button>
            </>
          )}
          <p className="auth-form__msg auth-form__msg--error" role="alert">
            {Object.values(errors).some(Boolean) ? t('Corrija os campos marcados acima.') : msg}
          </p>
          <div className="onb-actions">
            {step > 0 && (
              <button type="button" className="btn btn--outline" disabled={busy} onClick={goBack}>{t('Voltar')}</button>
            )}
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {last
                ? (busy ? (usesPlan ? t('Gerando seu plano…') : t('Salvando…')) : usesPlan ? t('Gerar meu treino') : t('Começar'))
                : t('Próximo passo')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
