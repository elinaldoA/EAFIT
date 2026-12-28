// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { availableModules, resolveModule, brandName, applyModuleTheme, cachedModulesConfig, cacheModulesConfig, withBetaModules, canSwitchModule, switchableModules, unreleasedSportNotice } from './sportModule';
import { MODULES, DEFAULT_MODULE_ID, BASE_TABS } from '../modules/registry';

const REGISTRY = [
  { id: 'musculacao', name: '', label: 'Musculação', icon: '🏋️', tabs: BASE_TABS, defaultTab: 'treino', released: true },
  { id: 'corrida', name: 'Run', label: 'Corrida', icon: '🏃', tabs: ['treino', 'perfil'], defaultTab: 'treino', released: false },
  { id: 'luta', name: 'Fight', label: 'Lutas', icon: '🥊', tabs: ['treino', 'perfil'], defaultTab: 'treino', released: true },
];

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-module');
});

describe('registro de módulos', () => {
  it('a musculação é o padrão, lançada e com as abas de sempre', () => {
    const base = MODULES.find(m => m.id === DEFAULT_MODULE_ID);
    expect(base).toMatchObject({ released: true, name: 'Gym', defaultTab: 'treino' });
    expect(base.tabs).toEqual(['historico', 'hidratacao', 'treino', 'nutricao', 'dash', 'suplementos', 'perfil']);
    expect(base.moreTabs).toEqual(['dash', 'suplementos', 'perfil']);
  });

  it('ids únicos e aba inicial entre as abas do módulo', () => {
    expect(new Set(MODULES.map(m => m.id)).size).toBe(MODULES.length);
    for (const m of MODULES) expect(m.tabs).toContain(m.defaultTab);
  });
});

describe('availableModules', () => {
  it('padrão e lançados sempre; não lançado só quando o painel libera', () => {
    expect(availableModules(undefined, REGISTRY).map(m => m.id)).toEqual(['musculacao', 'luta']);
    expect(availableModules({ enabled: ['corrida'] }, REGISTRY).map(m => m.id)).toEqual(['musculacao', 'corrida', 'luta']);
  });
});

describe('withBetaModules', () => {
  it('libera para a conta de teste o módulo que ainda não saiu para todos', () => {
    const cfg = withBetaModules({ enabled: [] }, { beta_modules: ['corrida'] });
    expect(availableModules(cfg).map(m => m.id)).toContain('corrida');
    expect(resolveModule({ esporte: 'corrida' }, cfg).id).toBe('corrida');
  });

  it('sem marca de teste fica como o painel mandou', () => {
    const cfg = { enabled: [] };
    expect(withBetaModules(cfg, { provider: 'email' })).toBe(cfg);
    expect(withBetaModules(cfg, undefined)).toBe(cfg);
    expect(resolveModule({ esporte: 'corrida' }, withBetaModules(cfg, { beta_modules: 'corrida' })).id).toBe(DEFAULT_MODULE_ID);
  });
});

describe('resolveModule', () => {
  it('sem escolha vale a musculação', () => {
    expect(resolveModule({}, undefined, REGISTRY).id).toBe('musculacao');
    expect(resolveModule(undefined, undefined, REGISTRY).id).toBe('musculacao');
  });

  it('respeita a escolha de um módulo disponível', () => {
    expect(resolveModule({ esporte: 'luta' }, undefined, REGISTRY).id).toBe('luta');
    expect(resolveModule({ esporte: 'corrida' }, { enabled: ['corrida'] }, REGISTRY).id).toBe('corrida');
  });

  it('módulo não liberado ou que não existe mais volta para a musculação', () => {
    expect(resolveModule({ esporte: 'corrida' }, { enabled: [] }, REGISTRY).id).toBe('musculacao');
    expect(resolveModule({ esporte: 'xadrez' }, undefined, REGISTRY).id).toBe('musculacao');
  });
});

describe('marca e tema', () => {
  it('EAFIT em todos; o nome do módulo vem depois', () => {
    expect(brandName(REGISTRY[0])).toBe('EAFIT');
    expect(brandName(REGISTRY[1])).toBe('EAFIT · Run');
  });

  it('marca <html data-module> só fora da musculação', () => {
    applyModuleTheme('corrida');
    expect(document.documentElement.getAttribute('data-module')).toBe('corrida');
    applyModuleTheme('musculacao');
    expect(document.documentElement.hasAttribute('data-module')).toBe(false);
  });

  it('guarda a liberação no aparelho e tolera cache torto', () => {
    expect(cachedModulesConfig()).toEqual({ enabled: [] });
    cacheModulesConfig({ enabled: ['corrida'] });
    expect(cachedModulesConfig()).toEqual({ enabled: ['corrida'] });
    localStorage.setItem('eafit_modules', '{quebrado');
    expect(cachedModulesConfig()).toEqual({ enabled: [] });
  });
});

describe('canSwitchModule (acessos separados)', () => {
  it('conta comum fica travada no módulo escolhido', () => {
    expect(canSwitchModule(undefined)).toBe(false);
    expect(canSwitchModule({})).toBe(false);
    expect(canSwitchModule({ beta_modules: [] })).toBe(false);
  });
  it('conta do teste fechado e o modo de desenvolvimento mantêm a troca', () => {
    expect(canSwitchModule({ beta_modules: ['corrida'] })).toBe(true);
    expect(canSwitchModule({}, true)).toBe(true);
  });
  it('quem já usava os dois (switch_modules) mantém a troca', () => {
    expect(canSwitchModule({ switch_modules: true })).toBe(true);
    expect(canSwitchModule({ switch_modules: 'true' })).toBe(false);
  });
});

describe('unreleasedSportNotice', () => {
  const released = [REGISTRY[0], REGISTRY[2]];
  it('esporte ainda não liberado: aviso genérico "em breve"', () => {
    expect(unreleasedSportNotice(released, 'corrida', REGISTRY)).toBe('Corrida chega em breve. Por enquanto, seu cadastro será em Musculação.');
  });
  it('módulo com data de abertura diz quando abre', () => {
    const reg = [...REGISTRY, { id: 'caminhada', label: 'Caminhada', released: false, opensOn: '01/01' }];
    expect(unreleasedSportNotice(released, 'caminhada', reg)).toBe('A Caminhada abre em 01/01. Por enquanto, seu cadastro será em Musculação.');
  });
  it('sem aviso para liberado, padrão, desconhecido ou sem link', () => {
    expect(unreleasedSportNotice(released, 'luta', REGISTRY)).toBe('');
    expect(unreleasedSportNotice(released, 'musculacao', REGISTRY)).toBe('');
    expect(unreleasedSportNotice(released, 'natacao', REGISTRY)).toBe('');
    expect(unreleasedSportNotice(released, null, REGISTRY)).toBe('');
  });
  it('liberado só por beta continua sem aviso se entrou na lista liberada', () => {
    expect(unreleasedSportNotice([...released, REGISTRY[1]], 'corrida', REGISTRY)).toBe('');
  });
});

describe('switchableModules', () => {
  const ids = list => list.map(m => m.id);
  const open = availableModules({ enabled: ['corrida', 'caminhada'] });

  it('com a Caminhada aberta, a conta antiga alterna entre o próprio esporte e ela', () => {
    expect(ids(switchableModules({}, {}, open))).toEqual(['musculacao', 'caminhada']);
    expect(ids(switchableModules({ esporte: 'corrida' }, {}, open))).toEqual(['corrida', 'caminhada']);
  });

  it('quem foi para a Caminhada consegue voltar ao esporte de origem', () => {
    expect(ids(switchableModules({ esporte: 'caminhada', esporte_origem: 'corrida' }, {}, open))).toEqual(['corrida', 'caminhada']);
  });

  it('cadastro feito na Caminhada continua só nela', () => {
    expect(switchableModules({ esporte: 'caminhada' }, {}, open)).toEqual([]);
  });

  it('antes da abertura nada muda para quem não tem a troca', () => {
    expect(switchableModules({}, {}, availableModules({ enabled: ['corrida'] }))).toEqual([]);
  });

  it('quem já tinha a troca completa continua com todos os esportes', () => {
    expect(switchableModules({}, { switch_modules: true }, open)).toBe(open);
  });
});
