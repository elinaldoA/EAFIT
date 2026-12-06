-- Tela de acesso: registra o clique no Google e as falhas dele (cancelou,
-- navegador de dentro de outro app, não abriu), que antes não apareciam.
--   google_click  detail = login | signup | navegador_interno
--   google_error  detail = código do erro
alter table public.auth_events drop constraint if exists auth_events_event_check;
alter table public.auth_events add constraint auth_events_event_check
  check (event in ('signup_start', 'signup_submit', 'signup_error', 'signup_ok', 'login_error', 'google_click', 'google_error'));
