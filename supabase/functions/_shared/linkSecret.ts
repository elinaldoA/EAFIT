// Segredo que assina os links dos e-mails (descadastro e pesquisa): secret
// EMAIL_LINK_SECRET. Antes era a service role; ela continua valendo para os
// links já enviados e, sem o secret novo, também para assinar.
function emailLinkSecret(): string {
  return Deno.env.get('EMAIL_LINK_SECRET') || '';
}

export function linkSecret(serviceRoleKey: string): string {
  return emailLinkSecret() || serviceRoleKey;
}

export function linkSecrets(serviceRoleKey: string): string[] {
  const own = emailLinkSecret();
  return own ? [own, serviceRoleKey] : [serviceRoleKey];
}
