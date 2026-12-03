import { useContext } from 'react';
import { RetryContext } from '../context/retryContext';

// Falha ao carregar uma tela ou um bloco: diz o que houve e oferece a saída.
export default function LoadError({ message }) {
  const retry = useContext(RetryContext);
  return (
    <div className="load-error">
      <p className="form-msg form-msg--error" role="alert">{message}</p>
      {retry && <button type="button" className="btn btn--small" onClick={retry}>Tentar de novo</button>}
    </div>
  );
}
