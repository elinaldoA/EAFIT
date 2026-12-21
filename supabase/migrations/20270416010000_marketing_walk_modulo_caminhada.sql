-- As peças de suspense do Walk (14 Reels + 14 Stories) usavam hide_when_module = 'walk', mas o módulo é
-- ligado como 'caminhada' (app_settings 'modules'.enabled, job liberar-modulo-caminhada). Com 'walk' elas
-- nunca sumiriam e seguiriam postando "Em breve" depois da abertura em 01/01/2027.
update public.marketing_autopost_queue
set hide_when_module = 'caminhada'
where hide_when_module = 'walk';
