// Chave do aparelho separada por conta: `<base>:<id do dono>`. O dono é o que
// lib/localData.js registra a cada sessão; sem dono (tela de acesso, testes),
// vale a base. As chaves antigas, sem o id, são migradas em claimLocalData.
export function userKey(base) {
  let owner = null;
  try { owner = localStorage.getItem('eafit_data_owner'); } catch { /* sem storage */ }
  return owner ? `${base}:${owner}` : base;
}
