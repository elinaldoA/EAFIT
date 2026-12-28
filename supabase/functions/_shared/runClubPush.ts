// Texto do push dos clubes de corrida. Puro, para o teste do app importar este mesmo arquivo.
export type RunClubKind = 'join' | 'owner' | 'closed' | 'goal';

export function runClubPush(
  lang: 'pt' | 'en', kind: RunClubKind, name: string, club: string, goalKm?: number | null,
): { title: string; body: string } {
  const en = lang === 'en';
  if (kind === 'join') {
    return en
      ? { title: `🏃 ${name} joined the club ${club}`, body: 'See the club ranking on the Challenges tab.' }
      : { title: `🏃 ${name} entrou no clube ${club}`, body: 'Veja o ranking do clube na aba Desafios.' };
  }
  if (kind === 'owner') {
    return en
      ? { title: `👑 You now run the club ${club}`, body: `${name} left and handed the club to you.` }
      : { title: `👑 Você agora cuida do clube ${club}`, body: `${name} saiu e passou o clube para você.` };
  }
  if (kind === 'closed') {
    return en
      ? { title: `The club ${club} was closed`, body: `${name} closed the club.` }
      : { title: `O clube ${club} foi encerrado`, body: `${name} encerrou o clube.` };
  }
  return en
    ? { title: `🎉 The club ${club} hit this month's goal!`, body: `${goalKm} km together. Well done!` }
    : { title: `🎉 O clube ${club} bateu a meta do mês!`, body: `${goalKm} km juntos. Parabéns!` };
}
