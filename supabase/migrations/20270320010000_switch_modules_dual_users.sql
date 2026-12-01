-- Acessos separados por modulo (Run x Gym): cada conta fica no modulo escolhido
-- no cadastro e nao troca de esporte pelo Perfil. Quem JA usava os dois
-- (treinos em training_days() E corridas em runs) mantem a troca: ganha
-- app_metadata.switch_modules = true, lido pelo app (canSwitchModule em
-- app-react/src/lib/sportModule.js). app_metadata so e gravado pelo servidor.
-- Roda uma vez, na data desta migration: cadastros novos nao entram.

update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || '{"switch_modules": true}'::jsonb
where u.id in (select distinct d.user_id from public.training_days() d)
  and u.id in (select distinct r.user_id from public.runs r);
