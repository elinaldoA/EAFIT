-- Modelo de push e e-mail do dia da abertura do EAFIT Walk (2027-01-01, 10h de Brasília).
-- Só o modelo: quem escolhe os destinatários e agenda é o painel (Transmissões).
insert into public.broadcast_templates (name, title, body)
select 'Walk: abertura (1º/01/2027, 10h)',
       '{nome}, o EAFIT Walk abriu 🚶',
       E'Caminhe com GPS e passos, meta diária, sequência e desafios com amigos.\n\nAbra o app, vá em Perfil › Meu esporte e escolha Caminhada.'
where not exists (select 1 from public.broadcast_templates where name = 'Walk: abertura (1º/01/2027, 10h)');
