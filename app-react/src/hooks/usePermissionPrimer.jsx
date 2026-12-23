import { useCallback, useEffect, useRef, useState } from 'react';
import PermissionPrimer from '../components/PermissionPrimer';
import { markPrimerAnswered } from '../lib/permissionPrimer';
import { primerItems, requestPermission, openAppSettings } from '../lib/permissionDevice';

// Antes de começar corrida/caminhada: `await ensure(['location', 'activity'])` mostra a
// explicação das permissões que ainda precisam de decisão e só então dispara o pedido do
// sistema. Sempre resolve (a atividade segue mesmo sem a permissão: o GPS e os passos
// só ficam de fora). Renderize `primer` no JSX da tela.
export function usePermissionPrimer() {
  const [open, setOpen] = useState(null); // { items, resolve }
  const pending = useRef(null);
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
    pending.current?.resolve();
  }, []);

  const ensure = useCallback(async kinds => {
    if (pending.current) return pending.current.promise;
    let items = [];
    try { items = await primerItems(kinds); } catch { /* sem como checar: segue sem explicar */ }
    if (!items.length || !alive.current) return undefined;
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    pending.current = { promise, resolve };
    setOpen({ items });
    return promise;
  }, []);

  // Fecha a tela e libera quem espera o ensure(). `after` roda antes de liberar:
  // quem chamou só segue depois da resposta do sistema.
  const close = useCallback(async after => {
    const p = pending.current;
    pending.current = null;
    if (alive.current) setOpen(null);
    try { await after?.(); } finally { p?.resolve(); }
  }, []);

  const onSkip = useCallback(() => {
    open?.items.forEach(it => markPrimerAnswered(it.kind));
    close();
  }, [open, close]);

  const onContinue = useCallback(mode => {
    const asked = mode === 'ask' ? open.items.filter(it => it.mode === 'ask') : open.items;
    // Marca antes do pedido: o GPS e o sensor não reabrem o pedido do sistema por conta própria.
    asked.forEach(it => markPrimerAnswered(it.kind));
    return close(async () => {
      if (mode === 'settings') { await openAppSettings(); return; }
      for (const it of asked) await requestPermission(it.kind);
    });
  }, [open, close]);

  const primer = open ? <PermissionPrimer items={open.items} onContinue={onContinue} onSkip={onSkip} /> : null;
  return { ensure, primer };
}
