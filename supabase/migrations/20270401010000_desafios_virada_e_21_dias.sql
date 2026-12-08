-- Desafios de fim de ano: "Desafio 21 dias" (musculação, 04 a 24/01/2027) e
-- "Corrida da virada" (EAFIT Run, 20 km de 26/12/2026 a 02/01/2027).
-- Pode rodar mais de uma vez: não duplica.

insert into public.challenges (owner_id, title, invite_code, start_date, end_date, is_official)
select null, 'Desafio 21 dias', upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
       date '2027-01-04', date '2027-01-24', true
where not exists (
  select 1 from public.challenges c
  where c.is_official and c.title = 'Desafio 21 dias' and c.start_date = date '2027-01-04'
);

insert into public.run_challenges (title, description, metric, goal, start_date, end_date)
select 'Corrida da virada', 'Some 20 km entre 26/12 e 02/01 e comece o ano em movimento.',
       'km', 20, date '2026-12-26', date '2027-01-02'
where not exists (
  select 1 from public.run_challenges c
  where c.title = 'Corrida da virada' and c.start_date = date '2026-12-26'
);
