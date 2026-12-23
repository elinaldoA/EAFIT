// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ toast: vi.fn(), api: {}, download: vi.fn() }));

vi.mock('../lib/supabase', () => ({ db: {} }));
vi.mock('../context/useToast', () => ({ useToast: () => h.toast }));
vi.mock('../lib/csv', async (importActual) => ({ ...(await importActual()), downloadCsv: (...a) => h.download(...a) }));
vi.mock('../lib/trainerImport', async (importActual) => ({
  ...(await importActual()),
  fetchImportLimits: (...a) => h.api.limits(...a),
  previewImport: (...a) => h.api.preview(...a),
  confirmImport: (...a) => h.api.confirm(...a),
  cancelInvites: (...a) => h.api.cancel(...a),
  fetchImportInvites: (...a) => h.api.list(...a),
}));

import ImportStudents from './ImportStudents';

const LIMITS = { max_rows: 200, daily: 20, open_max: 300, expires_days: 30, report_block: 3, consent_version: 'v1', remaining: 20 };
const csvFile = text => new File([text], 'alunos.csv', { type: 'text/csv' });
const previewOf = rows => ({
  limits: LIMITS,
  summary: rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {}),
  rows,
});

beforeEach(() => {
  h.toast.mockReset(); h.download.mockReset();
  h.api = {
    limits: vi.fn().mockResolvedValue(LIMITS),
    preview: vi.fn(),
    confirm: vi.fn().mockResolvedValue({ batch_id: 'b', queued: 1, skipped: { invalid_email: 1 } }),
    cancel: vi.fn().mockResolvedValue(1),
    list: vi.fn().mockResolvedValue([]),
  };
});
afterEach(cleanup);

async function pick(text) {
  render(<ImportStudents onBack={() => {}} />);
  await screen.findByText(/Você ainda pode convidar 20 hoje/);
  fireEvent.change(screen.getByLabelText('Arquivo CSV de alunos'), { target: { files: [csvFile(text)] } });
}

describe('ImportStudents', () => {
  it('arquivo -> pré-visualização com resumo e status por linha, problemas primeiro', async () => {
    h.api.preview.mockResolvedValue(previewOf([
      { line: 2, name: 'Ana', email: 'ana@x.com', status: 'ok' },
      { line: 3, name: 'Bia', email: null, status: 'invalid_email' },
    ]));
    await pick('Nome;E-mail;Tel\nAna;ana@x.com;1\nBia;bia@x\n');
    expect(await screen.findByText('1 de 2 prontos para convidar')).toBeTruthy();
    expect(screen.getByText(/Colunas ignoradas: Tel/)).toBeTruthy();
    expect(h.api.preview).toHaveBeenCalledWith([
      { line: 2, name: 'Ana', email: 'ana@x.com' }, { line: 3, name: 'Bia', email: 'bia@x' },
    ]);
    const items = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(items[0]).toMatch(/Bia.*E-mail inválido/);
    expect(items[1]).toMatch(/Ana.*Pronto para convidar/);
    fireEvent.click(screen.getByRole('button', { name: 'Baixar linhas com problema' }));
    expect(h.download).toHaveBeenCalled();
  });

  it('confirmar exige o aceite; mostra o aceite v2, envia o idioma e não fala de quem ficou de fora', async () => {
    h.api.preview.mockResolvedValue(previewOf([{ line: 2, name: 'Ana', email: 'ana@x.com', status: 'ok' }]));
    await pick('Nome;E-mail\nAna;ana@x.com\n');
    const confirm = await screen.findByRole('button', { name: 'Confirmar e enviar 1 convite' });
    expect(confirm.disabled).toBe(true);
    expect(screen.getByText(/convite vence em 30 dias/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /tem relação comigo ou espera meu contato/ }));
    fireEvent.click(screen.getByLabelText('Inglês'));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(await screen.findByText('1 convite entrou na fila de envio.')).toBeTruthy();
    expect(h.api.confirm).toHaveBeenCalledWith([{ line: 2, name: 'Ana', email: 'ana@x.com' }], 'en');
    expect(screen.queryByText(/não recebeu convite/)).toBeNull();
    expect(h.api.list).toHaveBeenCalledTimes(2);
  });

  it('acima do limite diário bloqueia a confirmação', async () => {
    h.api.preview.mockResolvedValue(previewOf([
      { line: 2, name: 'Ana', email: 'ana@x.com', status: 'ok' },
      { line: 3, name: 'Bia', email: 'bia@x.com', status: 'over_limit' },
    ]));
    await pick('Nome;E-mail\nAna;ana@x.com\nBia;bia@x.com\n');
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: /Confirmar e enviar/ }).disabled).toBe(true);
  });

  it('erro do servidor aparece traduzido', async () => {
    h.api.preview.mockRejectedValue({ message: 'import_blocked' });
    await pick('Nome;E-mail\nAna;ana@x.com\n');
    expect(await screen.findByText(/importação de alunos está bloqueada/)).toBeTruthy();
  });

  it('bloqueado: vê o canal de contestação e ainda lista e cancela convites', async () => {
    h.api.limits.mockRejectedValue({ message: 'import_blocked' });
    h.api.list.mockResolvedValue([{ id: 'i1', name: 'Ana', hint: 'a***@x.com', status: 'queued', created: '2026-12-01T10:00:00Z', sent: null }]);
    render(<ImportStudents onBack={() => {}} />);
    expect(await screen.findByText(/contato\.eafit@gmail\.com para contestar/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar convite de Ana' }));
    await waitFor(() => expect(h.api.cancel).toHaveBeenCalledWith(['i1']));
  });

  it('arquivo sem cabeçalho de e-mail não chama o servidor', async () => {
    await pick('Ana;ana@x.com\n');
    expect(await screen.findByText(/Não encontrei a coluna de e-mail/)).toBeTruthy();
    expect(h.api.preview).not.toHaveBeenCalled();
  });

  it('offline: avisa e não chama o servidor', async () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await pick('Nome;E-mail\nAna;ana@x.com\n');
    expect(await screen.findAllByText(/Sem internet/)).not.toHaveLength(0);
    expect(h.api.preview).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('lista de convites: status e cancelar só nos abertos', async () => {
    h.api.list.mockResolvedValue([
      { id: 'i1', name: 'Ana', hint: 'a***@x.com', status: 'sent', created: '2026-12-01T10:00:00Z', sent: '2026-12-02T10:00:00Z' },
      { id: 'i2', name: '', hint: 'b***@x.com', status: 'accepted', created: '2026-12-01T10:00:00Z', sent: null },
    ]);
    render(<ImportStudents onBack={() => {}} />);
    expect(await screen.findByText('Enviado')).toBeTruthy();
    expect(screen.getByText('Aceitou')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Cancelar convite de/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar convite de Ana' }));
    await waitFor(() => expect(h.api.cancel).toHaveBeenCalledWith(['i1']));
    expect(h.toast).toHaveBeenCalledWith('Convite cancelado');
  });
});
