import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/useAuth';
import ProfileAmbassadorSection from '../components/ProfileAmbassadorSection';
import ProfilePreferencesGroup from '../components/ProfilePreferencesGroup';
import ProfileAccountGroup from '../components/ProfileAccountGroup';
import { CommunityGroup } from '../components/ProfileCommunity';
import { useToast } from '../context/useToast';
import { useAvatar } from '../context/useAvatar';
import { useWorkout } from '../context/useWorkout';
import { enqueue } from '../lib/syncQueue';
import { todayDate, DEFAULT_WEEKLY_GOAL, computedWaterGoalLiters, DEFAULT_WATER_GOAL, getWaterGoalLiters, getWeeklyGoal } from '../data/treinoData';
import { fetchWeightLogs, upsertWeightLog } from '../lib/weightLog';
import { saveAvatar } from '../lib/avatar';
import { generatePlan } from '../data/workoutTemplates';
import { computeImcBracket } from '../data/workoutAdjustments';
import { createGeneratedPlan, listPlans, undoGeneratedPlan } from '../lib/workoutPlans';
import { useProfileData } from '../hooks/useProfileData';
import CollapsibleCard from '../components/CollapsibleCard';
import ProfileHeader from '../components/ProfileHeader';
import ProfilePersonalSection from '../components/ProfilePersonalSection';
import ProfileBodySection from '../components/ProfileBodySection';
import ProfileWorkoutPrefsSection from '../components/ProfileWorkoutPrefsSection';
import { focusFirstError } from '../lib/fieldErrors';
import { imcInfo, metaProgress } from '../lib/profileCalc';
import { WeeklyGoalSection, MacrosSection } from '../components/ProfileGoalsSection';
import ProfileNutritionSection from '../components/ProfileNutritionSection';
import { computeNutritionGoals, effectiveNutritionGoals, readGoalOverride, DEFAULT_META, nutritionProfile } from '../lib/nutritionGoals';
import ProfileSportSection from '../components/ProfileSportSection';
import RunWaitlistCard from '../components/RunWaitlistCard';
import WalkWaitlistCard from '../components/WalkWaitlistCard';
import { useSportModule } from '../hooks/useSportModule';
import { brandName } from '../lib/sportModule';
import { takeProfileCardToOpen } from '../lib/appNav';
import { useRunProfileStats } from '../modules/corrida/useRunProfileStats';
import { RunGoalSection, RunPrefsSection, RunShortcuts } from '../modules/corrida/RunProfile';
import { weeklyKmGoal } from '../modules/corrida/runProfileStats';
import { useWalkProfileStats, WalkGoalSection, WalkPrefsSection, WalkShortcuts } from '../modules/caminhada/WalkProfile';
import { readStepGoal, formatSteps } from '../modules/caminhada/walks';
import { BikeGoalSection, useBikeProfileStats } from '../modules/ciclismo/BikeProfile';
import { readKmGoal } from '../modules/ciclismo/rides';

import { bodyErrors, BODY_FIELD_IDS, cleanName, validWeeklyGoal, validWaterGoal } from '../lib/profileValidation';
import { getDisplayName } from '../lib/utils';
import { t, decimal, locale } from '../lib/i18n';
import { friendlyError } from '../lib/friendlyError';
export default function PerfilPage({ active }) {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  // Atalho vindo de uma notificação ou de um aviso do sino (ex.: resposta a um feedback).
  const [cardToOpen] = useState(takeProfileCardToOpen);
  const { markPending, refreshPlan, planByTrainer } = useWorkout();

  const md = user?.user_metadata || {};
  const [nome, setNome] = useState(md.nome || localStorage.getItem('profile_nome') || '');
  const [sobrenome, setSobrenome] = useState(md.sobrenome || localStorage.getItem('profile_sobrenome') || '');
  const [apelido, setApelido] = useState(md.apelido || localStorage.getItem('profile_apelido') || '');
  const [sexo, setSexo] = useState(md.sexo || localStorage.getItem('profile_sexo') || '');
  const [idade, setIdade] = useState(md.idade || localStorage.getItem('profile_idade') || '');
  const [peso, setPeso] = useState(md.peso || localStorage.getItem('profile_peso') || '');
  const [altura, setAltura] = useState(md.altura || localStorage.getItem('profile_altura') || '');
  const [meta, setMeta] = useState(md.meta || localStorage.getItem('profile_meta') || DEFAULT_META);
  const [nivel, setNivel] = useState(md.nivel || localStorage.getItem('profile_nivel') || 'intermediario');
  const [local, setLocal] = useState(md.local || localStorage.getItem('profile_local') || 'academia');
  const [temBarra, setTemBarra] = useState(md.temBarra === true);
  const [diasSemana, setDiasSemana] = useState(md.diasSemana || '');
  const [limitacoes, setLimitacoes] = useState(md.limitacoes || []);
  const [pesoAlvo, setPesoAlvo] = useState(md.pesoAlvo || localStorage.getItem('profile_pesoAlvo') || '');
  const [macroAgua, setMacroAgua] = useState(md.macroAgua || localStorage.getItem('profile_macroAgua') || '');
  const [weeklyGoal, setWeeklyGoal] = useState(md.weeklyGoal || localStorage.getItem('profile_weeklyGoal') || DEFAULT_WEEKLY_GOAL);
  const { stats, weightLogs, setWeightLogs } = useProfileData(active, user, toast);
  const { avatarData, setAvatarData } = useAvatar();

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  // Peso salvo mudou a faixa de IMC: convite para gerar um treino novo (antes trocava sozinho).
  const [imcInvite, setImcInvite] = useState(false);
  // Erros do "Meu corpo", mostrados junto de cada campo; mexer no campo apaga o dele.
  const [bodyErrs, setBodyErrs] = useState({});
  const clearBodyError = field => setBodyErrs(e => (e[field] ? { ...e, [field]: undefined } : e));
  // Os erros da última tentativa: abrem o "Meu corpo" (pode estar fechado quando
  // se pede um treino novo pelo "Meu treino") e levam ao primeiro campo.
  const [errorsToShow, setErrorsToShow] = useState(null);
  useEffect(() => { if (errorsToShow) focusFirstError(errorsToShow, BODY_FIELD_IDS); }, [errorsToShow]);
  // Marca os campos com problema, avisa e leva ao primeiro. Devolve se havia erro.
  function showBodyErrors(found) {
    setBodyErrs(found);
    if (!Object.keys(found).length) return false;
    toast(t('⚠️ Corrija os campos marcados em Meu corpo.'));
    setErrorsToShow(found);
    return true;
  }
  const { module: sport, available: sports, switchable } = useSportModule();
  // Módulo sem plano de musculação (corrida): o Perfil troca os cartões de
  // treino, nutrição e peso pelos do esporte.
  const usesWorkouts = sport.workoutPlan !== false;
  const isWalk = sport.id === 'caminhada';
  // Bike tem resumo e meta próprios: não herda os da corrida.
  const isBike = sport.id === 'ciclismo';
  const [stepGoal, setStepGoal] = useState(readStepGoal);
  const [kmGoal, setKmGoal] = useState(readKmGoal);
  const runStats = useRunProfileStats(active && !usesWorkouts && !isWalk && !isBike, user);
  const walkStats = useWalkProfileStats(active && isWalk, user, stepGoal);
  const bikeStats = useBikeProfileStats(active && isBike, user, kmGoal);

  // A meta do Bike também vai para a conta: é dela que o servidor tira o aviso de meta.
  function saveBikeGoal(next) {
    setKmGoal(next);
    updateProfile({ bikeWeeklyKm: next })
      .then(({ error }) => toast(error ? `❌ ${friendlyError(error)}` : t('🎯 Meta salva!')));
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUploadingAvatar(true);
    try {
      const dataUrl = await saveAvatar(user.id, file);
      setAvatarData(dataUrl);
      toast(t('✅ Foto de perfil atualizada'));
    } catch (err) {
      toast(`⚠️ ${friendlyError(err, t('Não foi possível atualizar a foto.'))}`);
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSavePersonal() {
    const fields = { nome: cleanName(nome), sobrenome: cleanName(sobrenome), apelido: cleanName(apelido) };
    const { error } = await updateProfile(fields);
    if (error) return toast(t('⚠️ Não foi possível salvar — tente novamente'));
    setNome(fields.nome);
    setSobrenome(fields.sobrenome);
    setApelido(fields.apelido);
    localStorage.setItem('profile_nome', fields.nome);
    localStorage.setItem('profile_sobrenome', fields.sobrenome);
    localStorage.setItem('profile_apelido', fields.apelido);
    toast(t('✅ Dados pessoais salvos!'));
  }

  // Devolve o plano que estava ativo e o gerado, para o aviso poder desfazer.
  async function generateAndActivatePlan() {
    let previous = null;
    try { previous = (await listPlans(user.id)).find(p => p.is_active) || null; } catch { /* sem o anterior, só não oferece desfazer */ }
    const generatedDays = await generatePlan({ peso: parseFloat(peso), altura: parseFloat(altura), meta, nivel, local, idade: parseInt(idade, 10) || undefined, diasSemana, limitacoes, ...(local === 'casa' && { temBarra }) });
    const generated = await createGeneratedPlan(user.id, t('Plano gerado {v1}', { v1: new Date().toLocaleDateString(locale) }), generatedDays);
    await refreshPlan();
    return { previous, generated };
  }

  function announceGeneratedPlan({ previous, generated }) {
    if (!previous || !generated?.id) { toast(t('✅ Novo treino gerado e ativado!')); return; }
    toast(t('✅ Novo treino gerado e ativado!'), 6000, {
      action: {
        label: t('Desfazer'),
        onClick: async () => {
          try {
            await undoGeneratedPlan(user.id, previous, generated.id);
            await refreshPlan();
            toast(t('↩️ Treino anterior de volta'));
          } catch (err) {
            console.error('undoGeneratedPlan:', err);
            toast(t('⚠️ Não foi possível desfazer. Reative o plano em "Editar treino".'));
          }
        },
      },
    });
  }

  async function handleSave() {
    if (showBodyErrors(bodyErrors({ sexo, idade, peso, altura, pesoAlvo }))) return;

    // O peso só muda o treino pela faixa de IMC (applyImcAdjustment). Como
    // generatePlan sorteia os exercícios da biblioteca, regenerar a cada
    // pesagem trocaria o treino inteiro toda semana e zeraria a progressão —
    // por isso só a mudança de faixa sugere um treino novo. E só sugere: trocar
    // sozinho surpreendia quem tinha ajustado o próprio treino (2 kg a mais
    // podiam trocar tudo). Plano do personal não recebe o convite (mesma regra
    // do ciclo automático em lib/workoutPlans.js).
    const prevBracket = parseFloat(md.peso) && parseFloat(md.altura) ? computeImcBracket(md.peso, md.altura) : null;
    const bracketChanged = !!prevBracket && !!parseFloat(peso) && !!parseFloat(altura)
      && computeImcBracket(peso, altura) !== prevBracket;

    const { error } = await updateProfile({ sexo, idade, peso, altura, pesoAlvo });
    if (error) return toast(t('⚠️ Não foi possível salvar — tente novamente'));
    localStorage.setItem('profile_sexo', sexo);
    localStorage.setItem('profile_idade', idade);
    localStorage.setItem('profile_peso', peso);
    localStorage.setItem('profile_altura', altura);
    localStorage.setItem('profile_pesoAlvo', pesoAlvo);

    if (user && peso) {
      try {
        await upsertWeightLog(user.id, todayDate(), parseFloat(peso));
        setWeightLogs(await fetchWeightLogs(user.id));
      } catch (err) {
        console.error('upsertWeightLog:', err);
        enqueue('weight_log', { userId: user.id, date: todayDate(), peso: parseFloat(peso) });
        markPending();
      }
    }

    if (user && usesWorkouts && bracketChanged && !planByTrainer) setImcInvite(true);
    toast(t('Perfil salvo!'));
  }

  // "Meu treino" salva só as preferências: um peso digitado e não salvo no outro
  // cartão não vai junto.
  async function handleSaveTraining() {
    const { error } = await updateProfile({ meta, nivel, local, ...(local === 'casa' && { temBarra }), diasSemana, limitacoes, ...(diasSemana && { weeklyGoal: diasSemana }) });
    if (error) return toast(t('⚠️ Não foi possível salvar — tente novamente'));
    localStorage.setItem('profile_meta', meta);
    localStorage.setItem('profile_nivel', nivel);
    localStorage.setItem('profile_local', local);
    if (diasSemana) {
      setWeeklyGoal(diasSemana);
      localStorage.setItem('profile_weeklyGoal', diasSemana);
    }
    toast(t('✅ Treino salvo!'));
  }

  // "Gerar treino novo" do convite: o convite já explica o que acontece, então sem outra confirmação.
  async function handleAcceptImcInvite() {
    if (!user || regenerating) return;
    setImcInvite(false);
    setRegenerating(true);
    try {
      announceGeneratedPlan(await generateAndActivatePlan());
    } catch (err) {
      console.error('regeneratePlan:', err);
      toast(t('⚠️ Erro ao gerar novo treino'));
      setImcInvite(true);
    } finally {
      setRegenerating(false);
    }
  }

  async function handleRegeneratePlan() {
    if (!user || regenerating) return;
    // O treino sai do peso e da altura: os dois têm que valer (antes, só preenchidos
    // bastava, e peso 850 gerava um treino com o IMC errado).
    const { peso: pesoErr, altura: alturaErr } = bodyErrors({ peso, altura });
    if (pesoErr || alturaErr) {
      showBodyErrors({ ...(pesoErr && { peso: pesoErr }), ...(alturaErr && { altura: alturaErr }) });
      return;
    }
    if (planByTrainer && !window.confirm(t('Seu plano atual foi montado pelo seu personal. Gerar um novo treino automático vai substituí-lo (ele continua salvo em "Editar treino"). Continuar?'))) return;

    setRegenerating(true);
    try {
      announceGeneratedPlan(await generateAndActivatePlan());
    } catch (err) {
      console.error('regeneratePlan:', err);
      toast(t('⚠️ Erro ao gerar novo treino'));
    } finally {
      setRegenerating(false);
    }
  }

  async function handleSaveWeeklyGoal() {
    if (!validWeeklyGoal(weeklyGoal)) return toast(t('⚠️ Escolha de 1 a 7 treinos por semana.'));
    const { error } = await updateProfile({ weeklyGoal });
    if (error) return toast(t('⚠️ Não foi possível salvar — tente novamente'));
    localStorage.setItem('profile_weeklyGoal', weeklyGoal);
    toast(t('📅 Meta semanal salva!'));
  }

  async function handleSaveWaterGoal() {
    if (!validWaterGoal(macroAgua)) return toast(t('⚠️ Meta de água entre 0,5 e 10 L.'));
    const { error } = await updateProfile({ macroAgua });
    if (error) return toast(t('⚠️ Não foi possível salvar — tente novamente'));
    localStorage.setItem('profile_macroAgua', macroAgua);
    toast(t('🎯 Meta de água salva!'));
  }

  // Dentro do card aberto, o IMC e o progresso acompanham o que está sendo digitado (prévia).
  const imc = imcInfo(parseFloat(peso), parseFloat(altura));
  const progress = useMemo(
    () => metaProgress(parseFloat(peso), parseFloat(pesoAlvo), weightLogs),
    [peso, pesoAlvo, weightLogs]
  );

  // Os resumos dos cards e o cabeçalho mostram o que está SALVO, com as mesmas
  // leituras das outras telas (Água, Treino, Nutrição): antes eles seguiam o
  // formulário, e um peso 850 digitado (ainda não salvo, e inválido) já
  // aparecia como "29,8L de água por dia" no card Metas.
  const saved = nutritionProfile(md);
  // Sugestão do campo de água (vazio = calculada pelo peso salvo, como na aba Água).
  const suggestedWaterGoal = computedWaterGoalLiters(saved.peso) ?? DEFAULT_WATER_GOAL;
  const weeklyGoalNum = getWeeklyGoal(user);
  const calcGoals = computeNutritionGoals(saved);
  const nutritionGoals = effectiveNutritionGoals(saved, readGoalOverride(md));
  const waterGoalLabel = decimal(getWaterGoalLiters(user));
  const savedImc = imcInfo(parseFloat(saved.peso), parseFloat(saved.altura));
  const fullName = [nome, sobrenome].filter(Boolean).join(' ');
  // Meta e nível, embaixo do nome no cartão do topo (só com plano de treino).
  const GOAL_LABEL = { massa: t('Ganho de massa'), forca: t('Aumento de força'), emagrecer: t('Emagrecimento'), definicao: t('Definição muscular'), saude: t('Saúde e bem-estar'), resistencia: t('Resistência / Condicionamento') };
  const LEVEL_LABEL = { iniciante: t('Iniciante'), intermediario: t('Intermediário'), avancado: t('Avançado') };
  const LOCAL_LABEL = { academia: t('Academia'), condominio: t('Academia do condomínio'), casa: t('Em casa') };
  const levelLabel = value => LEVEL_LABEL[String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()];
  const heroSubtitle = usesWorkouts ? [GOAL_LABEL[meta], levelLabel(nivel)].filter(Boolean).join(' · ') : '';
  // Como os outros resumos: o que está salvo, não o que está no formulário.
  const trainingSummary = [GOAL_LABEL[md.meta || DEFAULT_META], levelLabel(md.nivel || 'intermediario'), LOCAL_LABEL[md.local || 'academia']].filter(Boolean).join(' · ');
  const bodySummary = [saved.peso && `${saved.peso}kg`, saved.altura && `${saved.altura}cm`, savedImc && t('IMC {v1}', { v1: decimal(savedImc.value) })]
    .filter(Boolean).join(' · ') || t('Sexo, idade, peso e altura');

  return (
    <section id="page-perfil" className="page active">
      <ProfileHeader stats={stats} weeklyGoalNum={weeklyGoalNum} runStats={usesWorkouts ? null : isBike ? bikeStats : isWalk ? walkStats : runStats} name={getDisplayName(user)} avatar={avatarData} subtitle={heroSubtitle} onAvatarChange={handleAvatarChange} uploadingAvatar={uploadingAvatar} />

      <div className="section-group">
        <div className="section-group__label">{t('Meus dados')}</div>

        <CollapsibleCard icon="👤" title={t('Dados pessoais')} summary={fullName || apelido || t('Nome e apelido')}>
          <ProfilePersonalSection
            nome={nome} setNome={setNome} sobrenome={sobrenome} setSobrenome={setSobrenome}
            apelido={apelido} setApelido={setApelido} onSave={handleSavePersonal}
          />
        </CollapsibleCard>

        {!sports.some(m => m.id === 'corrida') && <RunWaitlistCard toast={toast} />}
        {!sports.some(m => m.id === 'caminhada') && <WalkWaitlistCard toast={toast} />}

        {switchable.length > 1 && (
          <CollapsibleCard icon={sport.icon} title={t('Meu esporte')} summary={`${sport.label} · ${brandName(sport)}`}>
            <ProfileSportSection key={sport.id} current={sport} modules={switchable} updateProfile={updateProfile} toast={toast} />
          </CollapsibleCard>
        )}

        <CollapsibleCard icon="📏" title={t('Meu corpo')} summary={bodySummary} defaultOpen={cardToOpen === 'corpo'} openRequest={errorsToShow}>
          <ProfileBodySection
            sexo={sexo} setSexo={setSexo} idade={idade} setIdade={setIdade}
            peso={peso} setPeso={setPeso} altura={altura} setAltura={setAltura}
            pesoAlvo={pesoAlvo} setPesoAlvo={setPesoAlvo}
            progress={progress} imc={imc} onSave={handleSave}
            regenerating={regenerating}
            imcInvite={imcInvite} onAcceptImcInvite={handleAcceptImcInvite} onDismissImcInvite={() => setImcInvite(false)}
            showTraining={usesWorkouts}
            errors={bodyErrs} onFieldChange={clearBodyError}
          />
        </CollapsibleCard>

        {usesWorkouts && (
          <CollapsibleCard icon="🏋" title={t('Meu treino')} summary={trainingSummary}>
            <ProfileWorkoutPrefsSection
              meta={meta} setMeta={setMeta} nivel={nivel} setNivel={setNivel} local={local} setLocal={setLocal}
              temBarra={temBarra} setTemBarra={setTemBarra}
              diasSemana={diasSemana} setDiasSemana={setDiasSemana} limitacoes={limitacoes} setLimitacoes={setLimitacoes}
              onSave={handleSaveTraining} regenerating={regenerating} onRegeneratePlan={handleRegeneratePlan}
            />
          </CollapsibleCard>
        )}

        {usesWorkouts ? (
          <>
            <CollapsibleCard
              icon="🎯" title={t('Metas e nutrição')}
              summary={(Number(weeklyGoalNum) === 1 ? t('1 treino/sem · {water} L', { water: waterGoalLabel }) : t('{weekly} treinos/sem · {water} L', { weekly: weeklyGoalNum, water: waterGoalLabel })) + (nutritionGoals ? t(' · {kcal} kcal', { kcal: nutritionGoals.kcal }) : '')}
            >
              <WeeklyGoalSection weeklyGoal={weeklyGoal} setWeeklyGoal={setWeeklyGoal} onSave={handleSaveWeeklyGoal} />
              <div className="collapse__divider" />
              <MacrosSection
                macroAgua={macroAgua} setMacroAgua={setMacroAgua}
                suggestedGoal={suggestedWaterGoal}
                onSave={handleSaveWaterGoal}
              />
              <div className="collapse__divider" />
              <ProfileNutritionSection goals={nutritionGoals} calc={calcGoals} user={user} updateProfile={updateProfile} toast={toast} />
            </CollapsibleCard>
          </>
        ) : isBike ? (
          <CollapsibleCard icon="🎯" title={t('Meta da semana')} summary={t('{v1} km por semana', { v1: kmGoal })}>
            <BikeGoalSection goal={kmGoal} onSaved={saveBikeGoal} />
          </CollapsibleCard>
        ) : isWalk ? (
          <>
            <CollapsibleCard
              icon="🎯" title={t('Meta diária')}
              summary={t('{n} passos por dia', { n: formatSteps(stepGoal) })}
            >
              <WalkGoalSection goal={stepGoal} onSaved={next => { setStepGoal(next); toast(t('🎯 Meta salva!')); }} />
            </CollapsibleCard>

            <CollapsibleCard icon="🚶" title={t('Preferências de caminhada')} summary={t('Pausa automática quando você para')}>
              <WalkPrefsSection />
            </CollapsibleCard>

            <WalkShortcuts />
          </>
        ) : (
          <>
            <CollapsibleCard
              icon="🎯" title={t('Metas')}
              summary={weeklyKmGoal(md) ? t('{v1} km por semana', { v1: decimal(weeklyKmGoal(md)) }) : t('Defina uma meta de km por semana')}
            >
              <RunGoalSection meta={md} updateProfile={updateProfile} toast={toast} />
            </CollapsibleCard>

            <CollapsibleCard icon="🏃" title={t('Preferências de corrida')} summary={t('Voz, pausa automática e GPS')}>
              <RunPrefsSection />
            </CollapsibleCard>

            <RunShortcuts meta={md} />
          </>
        )}
      </div>

      <ProfileAmbassadorSection />

      <ProfilePreferencesGroup user={user} updateProfile={updateProfile} toast={toast} usesWorkouts={usesWorkouts} walking={isWalk} sportId={sport.id} cardToOpen={cardToOpen} />

      <CommunityGroup user={user} toast={toast} usesWorkouts={usesWorkouts} walking={isWalk} cardToOpen={cardToOpen} showTutorial={!!sport.tutorial} />

      <ProfileAccountGroup user={user} toast={toast} />
    </section>
  );
}
