import { useState } from 'react';
import { chromeIntentUrl, externalAppUrl, isAndroid } from '../lib/inAppBrowser';
import { t } from '../lib/i18n';

// Aparece no lugar da ida ao Google quando a tela está aberta dentro de outro app.
export default function InAppBrowserNotice() {
  const [copied, setCopied] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const url = externalAppUrl();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setShowUrl(true); // sem permissão para copiar: mostra o link para selecionar
    }
  }

  return (
    <div className="auth-inapp" role="alert">
      <p>{t('O Google não permite entrar pelo navegador de dentro de outro app (Instagram, TikTok, Facebook…).')}</p>
      {isAndroid()
        ? <a className="btn btn--primary btn--full" href={chromeIntentUrl(url)}>{t('Abrir no Chrome')}</a>
        : <p>{t('Toque no menu (⋯) e escolha abrir no navegador, ou copie o link e cole no Safari.')}</p>}
      <button type="button" className="btn btn--outline btn--full" onClick={copy}>
        {copied ? t('Link copiado') : t('Copiar link')}
      </button>
      {showUrl && <p className="auth-inapp__url">{url}</p>}
      <p>{t('Se preferir, crie a conta com e-mail e senha aqui mesmo.')}</p>
    </div>
  );
}
