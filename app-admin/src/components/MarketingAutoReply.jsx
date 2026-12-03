import { useEffect, useState } from 'react';
import { fetchAutoReply, saveReplyRule, setAutoReplyEnabled } from '../lib/marketing';

const splitKeywords = s => s.split(',').map(k => k.trim()).filter(Boolean);
const splitReplies = s => s.split('\n').map(r => r.trim()).filter(Boolean);

function Rule({ rule, onSave }) {
  const [keywords, setKeywords] = useState(rule.keywords.join(', '));
  const [replies, setReplies] = useState(rule.replies.join('\n'));
  const [active, setActive] = useState(rule.active);
  const [busy, setBusy] = useState(false);
  const missing = active && !splitReplies(replies).length;

  async function save() {
    setBusy(true);
    await onSave(rule, { keywords: splitKeywords(keywords), replies: splitReplies(replies), active });
    setBusy(false);
  }

  return (
    <details>
      <summary>{rule.name} {!rule.active && <span className="badge badge--warning">Desligada</span>}</summary>
      <div className="stack">
        <label className="user-detail__meta">Palavras que ativam (separe por vírgula)
          <textarea className="input" rows={2} value={keywords} onChange={e => setKeywords(e.target.value)} />
        </label>
        <label className="user-detail__meta">Respostas (uma por linha; o sistema alterna entre elas; {'{nome}'} vira o primeiro nome no Facebook)
          <textarea className="input" rows={4} value={replies} onChange={e => setReplies(e.target.value)} />
        </label>
        <label><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Regra ligada</label>
        {missing && <p className="form-msg form-msg--error">Escreva ao menos uma resposta para ligar a regra.</p>}
        <div className="actions-row">
          <button type="button" className="btn btn--small" disabled={busy || missing} onClick={save}>Salvar regra</button>
        </div>
      </div>
    </details>
  );
}

// Liga/desliga a resposta automática e edita os textos.
export default function MarketingAutoReply() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => { fetchAutoReply().then(setData).catch(err => setMsg(`Erro: ${err.message}`)); }, []);

  async function run(action, ok) {
    setMsg('');
    try {
      await action();
      setData(await fetchAutoReply());
      setMsg(ok);
    } catch (err) {
      setMsg(`Erro: ${err.message}`);
    }
  }

  return (
    <section className="card stack" aria-label="Resposta automática">
      {data && (
        <>
          <label>
            <input type="checkbox" checked={data.enabled}
              onChange={e => { const on = e.target.checked; run(() => setAutoReplyEnabled(on), on ? 'Resposta automática ligada.' : 'Resposta automática desligada.'); }} />
            {' '}<strong>Responder sozinho o que é simples</strong>
          </label>
          <p className="user-detail__meta">
            Vale para comentários novos do Instagram e do Facebook. Saúde, dor, reclamação, comentários longos e o que
            nenhuma regra cobre ficam para você. Directs são configurados no Meta Business Suite.
          </p>
          {data.rules.map(r => (
            <Rule key={r.id} rule={r} onSave={(rule, values) => run(() => saveReplyRule(rule.id, values), `Regra “${rule.name}” salva.`)} />
          ))}
        </>
      )}
      {msg && <p className={`form-msg ${msg.startsWith('Erro') ? 'form-msg--error' : 'form-msg--ok'}`} role={msg.startsWith('Erro') ? 'alert' : 'status'}>{msg}</p>}
    </section>
  );
}
