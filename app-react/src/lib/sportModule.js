import { DEFAULT_MODULE_ID, MODULES } from '../modules/registry';
import { t } from './i18n';
import { preferredSport } from './sportPreference';

// Qual versão do app (módulo de esporte, modules/registry.js) cada pessoa vê.
// Sem escolha, com escolha de um módulo que não existe mais ou que ainda não
// foi liberado, vale a musculação — o app de sempre.

const CACHE_KEY = 'eafit_modules';
const BOOT_KEY = 'eafit_boot_module'; // lida também por public/boot-module.js

// Módulos que podem ser escolhidos agora: o padrão, os lançados e os que o
// painel admin liberou (app_settings.modules.enabled).
export function availableModules(modulesConfig, registry = MODULES) {
  const enabled = Array.isArray(modulesConfig?.enabled) ? modulesConfig.enabled : [];
  return registry.filter(m => m.id === DEFAULT_MODULE_ID || m.released || enabled.includes(m.id));
}

// Teste fechado: módulo ainda não liberado para todos, mas liberado para uma
// conta em app_metadata.beta_modules (ex.: ["corrida"]). app_metadata só é
// gravado pelo servidor (SQL ou service role), então ninguém se libera sozinho.
// Vale depois que a sessão renova o token (até 1 h) ou num novo login.
export function withBetaModules(modulesConfig, appMetadata) {
  const enabled = Array.isArray(modulesConfig?.enabled) ? modulesConfig.enabled : [];
  const beta = Array.isArray(appMetadata?.beta_modules)
    ? appMetadata.beta_modules.filter(id => typeof id === 'string')
    : [];
  if (!beta.length) return modulesConfig;
  return { ...modulesConfig, enabled: [...new Set([...enabled, ...beta])] };
}

// Acesso separado: cada conta fica no módulo escolhido no cadastro (Run só vê
// o Run, Gym só vê a Gym) e não troca de esporte sozinha. Só contas do teste
// fechado (app_metadata.beta_modules) e quem já usava os dois módulos quando a
// separação começou (app_metadata.switch_modules, gravado uma vez por migration)
// mantêm a troca; cadastros novos ficam separados. Ambos só o servidor grava.
export function canSwitchModule(appMetadata, dev = false) {
  return dev
    || appMetadata?.switch_modules === true
    || (Array.isArray(appMetadata?.beta_modules) && appMetadata.beta_modules.length > 0);
}

// Exceção ao acesso separado: o Walk aberto vale para todas as contas. Quem não
// tem a troca completa alterna só entre o próprio esporte e a Caminhada; para
// voltar, o app guarda de onde a pessoa saiu (user_metadata.esporte_origem).
// Quem se cadastrou na Caminhada não tem origem e continua só nela.
export const OPEN_SWITCH_ID = 'caminhada';

export function switchableModules(metadata, appMetadata, modules, dev = false) {
  if (canSwitchModule(appMetadata, dev)) return modules;
  if (!modules.some(m => m.id === OPEN_SWITCH_ID)) return [];
  const current = resolveModule(metadata, { enabled: modules.map(m => m.id) }, modules).id;
  const home = current === OPEN_SWITCH_ID ? metadata?.esporte_origem : current;
  if (home === OPEN_SWITCH_ID || !modules.some(m => m.id === home)) return [];
  return modules.filter(m => m.id === home || m.id === OPEN_SWITCH_ID);
}

export function resolveModule(metadata, modulesConfig, registry = MODULES) {
  const list = availableModules(modulesConfig, registry);
  return list.find(m => m.id === metadata?.esporte)
    || list.find(m => m.id === DEFAULT_MODULE_ID)
    || registry[0];
}

// A marca EAFIT vai em todos os módulos; o nome do módulo vem depois dela.
export const brandName = module => (module?.name ? `EAFIT · ${module.name}` : 'EAFIT');

// Cores e detalhes do módulo (styles/modules.css) via <html data-module>. A
// musculação não marca nada: é o visual padrão de tokens.css.
// `remember` (pessoa logada): grava o módulo também para o spinner e para a
// splash do próximo carregamento (<html data-spinner> e public/boot-module.js).
// Deslogado, o tema volta ao padrão mas o spinner segue o último módulo usado
// no aparelho, para a tela de login já carregar com o spinner certo.
export function applyModuleTheme(id, root = document.documentElement, remember = true) {
  const custom = id && id !== DEFAULT_MODULE_ID;
  if (custom) root.setAttribute('data-module', id);
  else root.removeAttribute('data-module');
  if (!remember) return;
  if (custom) root.setAttribute('data-spinner', id);
  else root.removeAttribute('data-spinner');
  try { localStorage.setItem(BOOT_KEY, id || DEFAULT_MODULE_ID); } catch { /* armazenamento bloqueado */ }
}

// Última liberação conhecida guardada no aparelho: até a configuração do
// painel chegar, quem está num módulo liberado não pisca na musculação.
export function cachedModulesConfig() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return parsed && Array.isArray(parsed.enabled) ? parsed : { enabled: [] };
  } catch {
    return { enabled: [] };
  }
}

export function cacheModulesConfig(modulesConfig) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ enabled: modulesConfig?.enabled || [] }));
  } catch { /* armazenamento bloqueado */ }
}

// Quem chega por ?esporte=<módulo> ainda não liberado para todos (`released` do
// hook useSportModule) é cadastrado em Musculação; este é o aviso que explica
// isso. Devolve '' se não há link, se o módulo não existe ou já está liberado.
// A preferência guardada NÃO é apagada: quando o módulo abrir, ela vale.
export function unreleasedSportNotice(releasedModules, pref = preferredSport(), registry = MODULES) {
  const mod = registry.find(m => m.id === pref);
  if (!mod || mod.id === DEFAULT_MODULE_ID || releasedModules.some(m => m.id === mod.id)) return '';
  const base = mod.opensOn
    ? t('A {sport} abre em {date}.', { sport: mod.label, date: mod.opensOn })
    : t('{sport} chega em breve.', { sport: mod.label });
  return `${base} ${t('Por enquanto, seu cadastro será em Musculação.')}`;
}
