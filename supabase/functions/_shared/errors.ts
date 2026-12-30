// O que pode voltar para o cliente e o que fica só no log. Erro do banco, do
// GoTrue ou do runtime vira GENERIC_ERROR; só PublicError leva o próprio texto.
export const GENERIC_ERROR = 'Não foi possível concluir agora.';

export class PublicError extends Error {}

// Apaga tokens e segredos de um texto antes de ele ir para log, banco ou tela.
export function redact(text: string): string {
  return text
    .replace(/((?:access_token|client_secret|client_key|refresh_token|fb_exchange_token|input_token|appsecret_proof|upload_id|assertion|code)=)[^&\s"']+/gi, '$1***')
    .replace(/("(?:access_token|client_secret|refresh_token|fb_exchange_token)"\s*:\s*")[^"]+/gi, '$1***')
    .replace(/\b(Bearer|OAuth)\s+[A-Za-z0-9._~+/=|-]{8,}/g, '$1 ***')
    .replace(/\bEAA[A-Za-z0-9]{20,}/g, '***')
    .replace(/\bya29\.[A-Za-z0-9._-]+/g, '***');
}

// Texto de um erro para log: nunca o objeto inteiro (pode trazer URL e token).
export function errorText(err: unknown): string {
  const message = (err as { message?: unknown } | null | undefined)?.message;
  return redact(typeof message === 'string' ? message : String(err)).slice(0, 500);
}

export function publicMessage(err: unknown): string {
  return err instanceof PublicError ? errorText(err) : GENERIC_ERROR;
}

// Para o corpo da resposta: o motivo vai para o log, quem chamou recebe o genérico.
export function hidden(context: string, err: unknown): string {
  console.error(`${context}:`, errorText(err));
  return GENERIC_ERROR;
}
