-- Alerta function_search_path_mutable do Supabase: fixa o search_path de tres
-- funcoes que nao o tinham. Nenhuma usa objetos do schema (so operadores e
-- colunas da propria linha), entao o comportamento nao muda.
alter function public.push_platform(text) set search_path = public;
alter function public.run_events_touch() set search_path = public;
alter function public.trainer_clients_reset_share() set search_path = public;
