import { useContext } from 'react';
import { RetryContext } from '../context/retryContext';

// Falha ao carregar uma tela ou um bloco: diz o que houve e oferece a saída.
// `onRetry` refaz só a consulta do bloco (sem remontar a tela); sem ele, usa o
// "tentar de novo" do Layout.
export default function LoadError({ message, onRetry }) {
  const ctxRetry = useContext(RetryContext);
  const retry = onRetry || ctxRetry;
  return (
    <div className="load-error">
      <p className="form-msg form-msg--error" role="alert">{message}</p>
      {retry && <button type="button" className="btn btn--small" onClick={retry}>Tentar de novo</button>}
    </div>
  );
}
