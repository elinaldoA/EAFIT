// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { rpc, invoke } = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock('./supabase', () => ({ db: { rpc, functions: { invoke } } }));

import {
  cleanName, cleanEmail, parseImportCsv, decodeCsvBuffer, templateCsv, problemsCsv, friendlyImportError,
  importFileError, takeInviteOptoutToken, sendInviteOptout, fetchImportInvites, confirmImport, MAX_ROWS,
  CONSENT_VERSION, consentTerms, consentDeclaration, inviteStatusLabel,
} from './trainerImport';

const cases = JSON.parse(readFileSync(resolve(process.cwd(), '../supabase/functions/_shared/trainerInviteCases.json'), 'utf8'));

beforeEach(() => vi.clearAllMocks());

describe('higiene (paridade com banco e edge function)', () => {
  it.each(cases.names)('nome $in', ({ in: input, out }) => {
    expect(cleanName(input)).toBe(out);
  });
  it.each(cases.emails)('e-mail $in', ({ in: input, out }) => {
    expect(cleanEmail(input)).toBe(out);
  });
  it('nome: só letras, acentos, espaço, apóstrofo e hífen', () => {
    expect(cleanName('PIX-pendente-ligue-11999999999')).toBe('PIX-pendente-ligue');
    expect(cleanName(" -'’Ana D’Ávila’- ")).toBe('Ana D’Ávila');
    expect(cleanName('Ana\u202Eavlis\u200Bx．／')).toBe('Ana avlis x');
    expect(cleanName('Jose\u0301')).toBe('José');
    expect(cleanName(null)).toBe('');
  });
  it('corta o nome em 40 caracteres e apara de novo', () => {
    expect(cleanName('a'.repeat(100))).toHaveLength(40);
    expect(cleanName(`${'a'.repeat(39)} bcd`)).toBe('a'.repeat(39));
    expect(cleanName(`${'a'.repeat(38)}-'bcd`)).toBe('a'.repeat(38));
  });
});

describe('parseImportCsv', () => {
  it('lê ponto e vírgula, com BOM, e ignora linhas vazias', () => {
    const out = parseImportCsv('\uFEFFNome;E-mail\r\nAna;ana@x.com\r\n;\r\n\r\nBia;bia@x.com\r\n');
    expect(out.error).toBeUndefined();
    expect(out.rows).toEqual([
      { line: 2, name: 'Ana', email: 'ana@x.com' },
      { line: 5, name: 'Bia', email: 'bia@x.com' },
    ]);
  });

  it('lê vírgula, aspas e variações de cabeçalho; ignora colunas extras com aviso', () => {
    const out = parseImportCsv('Telefone,"E-mail do aluno",Nome completo\n119,a@x.com,"Silva, Ana"\n');
    expect(out.rows).toEqual([{ line: 2, name: 'Silva Ana', email: 'a@x.com' }]);
    expect(out.ignoredColumns).toEqual(['Telefone']);
  });

  it('higieniza o nome como o servidor', () => {
    const out = parseImportCsv('nome;email\n=HYPERLINK("x");a@x.com\n');
    expect(out.rows[0].name).toBe('HYPERLINK x');
  });

  it('só e-mail: nome vazio', () => {
    expect(parseImportCsv('email\na@x.com').rows).toEqual([{ line: 2, name: '', email: 'a@x.com' }]);
  });

  it('erros: vazio, sem cabeçalho e linhas demais', () => {
    expect(parseImportCsv('').error).toBe('empty');
    expect(parseImportCsv('Nome;E-mail\n').error).toBe('empty');
    expect(parseImportCsv('Ana;ana@x.com\n').error).toBe('no_header');
    const many = `nome;email\n${Array.from({ length: MAX_ROWS + 1 }, (_, i) => `A${i};a${i}@x.com`).join('\n')}`;
    const out = parseImportCsv(many);
    expect(out.error).toBe('too_many_rows');
    expect(out.count).toBe(MAX_ROWS + 1);
    expect(parseImportCsv(`nome;email\n${Array.from({ length: MAX_ROWS }, (_, i) => `A${i};a${i}@x.com`).join('\n')}`).rows).toHaveLength(MAX_ROWS);
  });
});

describe('decodeCsvBuffer', () => {
  it('UTF-8 com e sem BOM', () => {
    expect(decodeCsvBuffer(new TextEncoder().encode('José'))).toBe('José');
    expect(decodeCsvBuffer(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('José')]))).toBe('José');
  });
  it('Windows-1252 quando não é UTF-8', () => {
    expect(decodeCsvBuffer(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9]))).toBe('José');
  });
});

describe('modelo e relatório', () => {
  it('modelo tem só o cabeçalho Nome;E-mail', () => {
    expect(templateCsv()).toBe('\uFEFFNome;E-mail\r\n');
  });
  it('relatório de problemas escapa fórmula de planilha', () => {
    const csv = problemsCsv([
      { line: 2, name: '=1+1', email: '@x', status: 'invalid_email' },
      { line: 3, name: 'Ok', email: 'ok@x.com', status: 'ok' },
    ]);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain("'@x");
    expect(csv).not.toContain('ok@x.com');
  });
});

describe('erros', () => {
  it('traduz cada código do servidor', () => {
    const codes = ['not_authenticated', 'not_authorized', 'email_not_confirmed', 'import_blocked', 'empty', 'too_many_rows', 'consent_required', 'rate_limited', 'invalid_lang'];
    const msgs = codes.map(c => friendlyImportError({ message: c }));
    expect(new Set(msgs).size).toBe(codes.length);
    expect(friendlyImportError({ message: 'boom' })).toBe('Não foi possível concluir. Tente de novo.');
  });
  it('offline pede internet', () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(friendlyImportError({ message: 'rate_limited' })).toMatch(/Sem internet/);
    spy.mockRestore();
  });
  it('erros de arquivo têm texto', () => {
    expect(importFileError('too_many_rows', 250)).toMatch(/250/);
    expect(importFileError('x')).toMatch(/ler o arquivo/);
  });
});

describe('aceite do personal', () => {
  // Mudou o texto? Suba CONSENT_VERSION (e trainer_import_config) junto.
  it('texto exato da versão v2', () => {
    expect(CONSENT_VERSION).toBe('v2');
    expect([...consentTerms(30), consentDeclaration()]).toEqual([
      'Você é o controlador dos dados das pessoas desta lista (LGPD). O EAFIT envia o convite em seu nome e cuida do envio e do descadastro.',
      'Use só nomes e e-mails de pessoas que você atende ou com quem já conversou sobre treino, e que esperam receber este convite. Não use listas compradas, de terceiros ou de pessoas que nunca falaram com você.',
      'O EAFIT envia um único e-mail por pessoa, com seu nome. Depois do envio, apagamos o e-mail completo. O nome e o e-mail abreviado ficam na sua lista até o convite vencer, e guardamos uma marca codificada (hash) para evitar repetição e respeitar o descadastro.',
      'Ninguém vira seu aluno sem aceitar o vínculo no app. Quem não aceitar não recebe mais nada, e o convite vence em 30 dias.',
      'Quem pedir para não receber nunca mais receberá convites de nenhum personal. Se várias pessoas disserem que não conhecem você, suas importações são bloqueadas.',
      'Você não verá quem se descadastrou nem quem já tem personal.',
      'Declaro que cada pessoa desta lista tem relação comigo ou espera meu contato, que tenho o direito de convidá-la, e que sou responsável por este uso.',
    ]);
  });
  it('a lista não traz estados que revelem descadastro', () => {
    expect(inviteStatusLabel('opted_out')).toBe('opted_out');
    expect(inviteStatusLabel('skipped')).toBe('skipped');
  });
});

describe('RPCs e descadastro', () => {
  it('confirmImport manda versão e idioma; lista mapeia colunas', async () => {
    rpc.mockResolvedValue({ data: { queued: 1 }, error: null });
    await confirmImport([{ line: 2 }], 'en');
    expect(rpc).toHaveBeenCalledWith('trainer_import_confirm', { p_rows: [{ line: 2 }], p_consent_version: 'v2', p_lang: 'en' });
    rpc.mockResolvedValue({ data: [{ iv_id: 'i', iv_name: null, iv_hint: 'a***@x.com', iv_status: 'sent', iv_created: 'c', iv_sent: 's', iv_expires: 'e' }], error: null });
    expect((await fetchImportInvites())[0]).toMatchObject({ id: 'i', name: '', hint: 'a***@x.com', status: 'sent' });
    rpc.mockResolvedValue({ data: null, error: new Error('rate_limited') });
    await expect(confirmImport([])).rejects.toThrow('rate_limited');
  });

  it('takeInviteOptoutToken tira o código da barra de endereço', () => {
    window.history.replaceState(null, '', '/app/?x=1&convite-descadastro=abc.def#a');
    expect(takeInviteOptoutToken()).toBe('abc.def');
    expect(window.location.search).toBe('?x=1');
    expect(takeInviteOptoutToken()).toBeNull();
  });

  it('sendInviteOptout manda token e motivo; falha vira false', async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    expect(await sendInviteOptout('tok', 'unknown')).toBe(true);
    expect(invoke).toHaveBeenCalledWith('trainer-invite-optout', { body: { token: 'tok', reason: 'unknown' } });
    await sendInviteOptout('tok', 'qualquer');
    expect(invoke).toHaveBeenLastCalledWith('trainer-invite-optout', { body: { token: 'tok', reason: 'optout' } });
    invoke.mockResolvedValue({ data: null, error: new Error('x') });
    expect(await sendInviteOptout('tok', 'optout')).toBe(false);
    invoke.mockRejectedValue(new Error('rede'));
    expect(await sendInviteOptout('tok', 'optout')).toBe(false);
  });
});
