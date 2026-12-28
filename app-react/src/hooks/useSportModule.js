import { useEffect } from 'react';
import { useAuth } from '../context/useAuth';
import { useAppConfig } from '../context/useAppConfig';
import { MODULES } from '../modules/registry';
import { availableModules, resolveModule, cachedModulesConfig, cacheModulesConfig, withBetaModules, switchableModules } from '../lib/sportModule';

// Módulo de esporte da pessoa logada (lib/sportModule.js) e os que ela pode
// escolher. Trocar o esporte no Perfil grava na conta e a troca vale na hora.
export function useSportModule() {
  const { user } = useAuth();
  const { config, loaded } = useAppConfig();
  const fromPanel = loaded ? config.modules : cachedModulesConfig();
  // Em desenvolvimento (npm run dev) todo módulo aparece, para testar antes de liberar.
  const modulesConfig = import.meta.env.MODE === 'development'
    ? { enabled: MODULES.map(m => m.id) }
    : withBetaModules(fromPanel, user?.app_metadata);

  useEffect(() => {
    if (loaded) cacheModulesConfig(config.modules);
  }, [loaded, config.modules]);

  const available = availableModules(modulesConfig);

  return {
    // Esportes entre os quais esta conta pode alternar no Perfil (vazio: nenhum).
    switchable: switchableModules(user?.user_metadata, user?.app_metadata, available, import.meta.env.MODE === 'development'),
    module: resolveModule(user?.user_metadata, modulesConfig),
    available,
    // Só o que está liberado para todos (lançado ou ligado no painel): sem o
    // modo de desenvolvimento nem a liberação por conta. O cadastro usa esta
    // lista, para a pergunta de esporte só aparecer depois do lançamento.
    released: availableModules(fromPanel),
  };
}
