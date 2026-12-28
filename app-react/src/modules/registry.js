import { lazy } from 'react';
import { t } from '../lib/i18n';
import { importPage } from '../lib/chunkReload';
import { RUN_NAV_ITEMS } from './corrida/nav';
import { WALK_NAV_ITEMS } from './caminhada/nav';
import { BIKE_NAV_ITEMS } from './ciclismo/nav';
import { subscribeLiveWalk, isWalkActive } from './caminhada/liveWalk';
import { subscribeLiveRun, isRunActive } from './corrida/liveRun';
import { subscribeLiveRide, isRideActive } from './ciclismo/liveRide';

// Módulos de esporte: um app só, e cada esporte é uma versão dele com
// identidade própria (nome, cor, ícone, abas e telas) sob a marca EAFIT, que
// aparece em todos ("EAFIT · Run"). A escolha da pessoa fica na conta
// (user_metadata.esporte) e a regra de qual módulo vale está em
// lib/sportModule.js.
//
// Para criar um módulo, acrescente uma entrada aqui com:
//   id         chave gravada na conta e em <html data-module> (cores em styles/modules.css)
//   name       sufixo da marca: 'Run' vira "EAFIT · Run"; vazio = só "EAFIT"; a musculação é "EAFIT · Gym"
//   label      nome do esporte no seletor do cadastro e do Perfil
//   icon       emoji do seletor e do card do Perfil
//   tabs       abas da navegação inferior, na ordem (chaves de BottomNav/App.jsx)
//   moreTabs   (opcional) abas de `tabs` que ficam no menu "Mais" em vez da barra
//   defaultTab aba que abre primeiro
//   released   true = qualquer pessoa pode escolher; false = só aparece depois
//              de liberado no painel admin (app_settings.modules.enabled)
//   navItems   abas próprias do módulo: [{ key, label, icon }] (BottomNav)
//   pages      telas das abas próprias: { chave: componente lazy }
//   Host       componente sempre montado no app do módulo (ex.: corrida ao vivo)
//   workoutPlan   false = o módulo não usa plano de musculação: o cadastro não
//                 pergunta objetivo/local nem gera treino
//   busy       { subscribe, get }: true trava manutenção/atualização obrigatória
//              (ex.: corrida rodando — trocar a tela mataria o GPS)
//   tutorial   mostra o tutorial guiado da musculação
//
// Nada fora deste registro deve perguntar "qual é o esporte?": cada diferença
// entre as versões vira um campo do módulo.

export const DEFAULT_MODULE_ID = 'musculacao';

export const BASE_TABS = Object.freeze(['historico', 'hidratacao', 'treino', 'nutricao', 'dash', 'suplementos', 'perfil']);
// Abas de `tabs` que saem da barra e ficam no menu "Mais" (continuam rotas normais).
export const MORE_TABS = Object.freeze(['dash', 'suplementos', 'perfil']);

export const MODULES = Object.freeze([
  Object.freeze({
    id: DEFAULT_MODULE_ID,
    name: 'Gym',
    label: t('Musculação'),
    icon: '🏋️',
    blurb: t('Treino na academia, plano pronto e evolução de carga'),
    tabs: BASE_TABS,
    moreTabs: MORE_TABS,
    defaultTab: 'treino',
    released: true,
    tutorial: true,
  }),
  Object.freeze({
    id: 'corrida',
    name: 'Run',
    label: t('Corrida'),
    icon: '🏃',
    blurb: t('GPS, voz a cada km, programa 5K/10K e desafios com amigos'),
    // Gravar fica no meio da barra; sem menu "Mais".
    tabs: Object.freeze(['inicio', 'desafios', 'gravar', 'voce', 'perfil']),
    defaultTab: 'inicio',
    released: false,
    navItems: RUN_NAV_ITEMS,
    pages: {
      inicio: lazy(() => importPage(() => import('./corrida/RunFeedPage'))),
      gravar: lazy(() => importPage(() => import('./corrida/RunHomePage'))),
      desafios: lazy(() => importPage(() => import('./corrida/RunChallengesPage'))),
      voce: lazy(() => importPage(() => import('./corrida/RunHistoryPage'))),
    },
    Host: lazy(() => importPage(() => import('./corrida/LiveRunHost'))),
    workoutPlan: false,
    busy: { subscribe: subscribeLiveRun, get: isRunActive },
  }),
  Object.freeze({
    id: 'caminhada',
    name: 'Walk',
    label: t('Caminhada'),
    icon: '🚶',
    blurb: t('Caminhada ao vivo com GPS e passos, meta diária, sequência e desafios com amigos'),
    tabs: Object.freeze(['inicio', 'desafios', 'caminhar', 'voce', 'perfil']),
    defaultTab: 'inicio',
    released: false,
    // Data mostrada no aviso de quem chega pelo link antes da abertura. Remover ao liberar.
    opensOn: t('01/01'),
    navItems: WALK_NAV_ITEMS,
    pages: {
      inicio: lazy(() => importPage(() => import('./caminhada/WalkHomePage'))),
      caminhar: lazy(() => importPage(() => import('./caminhada/WalkLogPage'))),
      desafios: lazy(() => importPage(() => import('./caminhada/WalkChallengesPage'))),
      voce: lazy(() => importPage(() => import('./caminhada/WalkHistoryPage'))),
    },
    Host: lazy(() => importPage(() => import('./caminhada/LiveWalkHost'))),
    workoutPlan: false,
    busy: { subscribe: subscribeLiveWalk, get: isWalkActive },
  }),
  Object.freeze({
    id: 'ciclismo',
    name: 'Bike',
    label: t('Ciclismo'),
    icon: '🚴',
    blurb: t('Pedal com GPS, velocidade, altimetria e desafios com amigos'),
    tabs: Object.freeze(['inicio', 'desafios', 'pedalar', 'voce', 'perfil']),
    defaultTab: 'inicio',
    released: false,
    // Data mostrada no aviso de quem chega pelo link antes da abertura. Remover ao liberar.
    opensOn: t('01/02'),
    navItems: BIKE_NAV_ITEMS,
    pages: {
      inicio: lazy(() => importPage(() => import('./ciclismo/BikeHomePage'))),
      pedalar: lazy(() => importPage(() => import('./ciclismo/BikeRidePage'))),
      desafios: lazy(() => importPage(() => import('./ciclismo/BikeChallengesPage'))),
      voce: lazy(() => importPage(() => import('./ciclismo/BikeHistoryPage'))),
    },
    Host: lazy(() => importPage(() => import('./ciclismo/LiveRideHost'))),
    workoutPlan: false,
    busy: { subscribe: subscribeLiveRide, get: isRideActive },
  }),
]);
