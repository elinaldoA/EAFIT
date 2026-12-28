#!/usr/bin/env python3
"""Virada do site para "EAFIT Walk aberto" (abertura: 2027-01-01 10h de Brasília).

Uso (a partir de app-react/), depois das 10h do dia 01/01/2027, de preferência
depois de conferir que o app já mostra Caminhada em Perfil > Meu esporte:

    python scripts/virada-walk.py            # aplica
    npx vitest run scripts/build-site.test.js src/data/landingI18n.test.js

Troca "em breve"/contador/lista de espera por "já abriu" na home, em /walk/, em
/sobre/ e no rodapé de todas as páginas, com o inglês em i18n-en.js, e ajusta o
teste do Walk. Não faz commit nem deploy. Cada troca confere que o texto antigo
existe exatamente uma vez (ou o número esperado) e aborta sem gravar nada se
alguma falhar. Depois de usar, apague este arquivo.
"""
import io, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
LAND = os.path.join(ROOT, 'public', 'landing')
files = {}
crlf = set()  # arquivos com quebra de linha do Windows: os textos abaixo usam \n


def load(rel):
    if rel not in files:
        with io.open(os.path.join(ROOT, rel), encoding='utf-8', newline='') as f:
            text = f.read()
        if '\r\n' in text:
            crlf.add(rel)
        files[rel] = text.replace('\r\n', '\n')
    return files[rel]


def sub(rel, old, new, count=1):
    s = load(rel)
    n = s.count(old)
    if n != count:
        sys.exit('ERRO: %s: esperava %d ocorrência(s) e achei %d de:\n%s' % (rel, count, n, old[:200]))
    files[rel] = s.replace(old, new)


L = 'public/landing/'

# ---------- rodapé: "Walk · em breve" -> "Walk" em toda página que o tem ----------
FOOT_OLD = '<li><a href="/walk/">Walk · em breve</a></li>'
FOOT_NEW = '<li><a href="/walk/">Walk</a></li>'
for dirpath, _, names in os.walk(LAND):
    for name in names:
        if name.endswith('.html'):
            rel = os.path.relpath(os.path.join(dirpath, name), ROOT).replace(os.sep, '/')
            if FOOT_OLD in load(rel):
                sub(rel, FOOT_OLD, FOOT_NEW)

# ---------- /walk/ ----------
W = L + 'walk/index.html'
T_OLD = 'EAFIT Walk vem aí: entre na lista'
T_NEW = 'EAFIT Walk: o EAFIT para quem caminha'
sub(W, '<title>%s</title>' % T_OLD, '<title>%s</title>' % T_NEW)
sub(W, 'content="%s"' % T_OLD, 'content="%s"' % T_NEW, 2)
D_OLD = 'Vem aí o EAFIT Walk, o EAFIT para quem caminha. Deixe seu e-mail e a gente avisa no dia em que abrir.'
D_NEW = 'O EAFIT Walk já abriu: caminhe com GPS e passos, meta diária, sequência e desafios com amigos. Abra o app e escolha Caminhada.'
sub(W, D_OLD, D_NEW, 3)
sub(W, 'Em breve · EAFIT Walk</span>', 'Já abriu · EAFIT Walk</span>')
sub(W, 'Um passo de cada vez. Vem aí.', 'Um passo de cada vez. Já abriu.')
sub(W, 'Estamos preparando um EAFIT inteiro para quem caminha:', 'Agora tem um EAFIT inteiro para quem caminha:')

s = load(W)
a = s.index('        <div class="run-countdown"')
b = s.index('      </div>\n    </section>', a)
files[W] = s[:a] + (
    '        <div class="hero-actions" style="justify-content:center"><a class="btn btn-primary btn-lg" href="/app/">Abrir o app</a></div>\n'
    '        <p class="hint walk-note">No app, vá em Perfil › Meu esporte e escolha Caminhada.</p>\n'
) + s[b:]

s = load(W)
a = s.index('    <section id="avise-me">')
b = s.index('</section>', a) + len('</section>')
files[W] = s[:a] + (
    '    <section id="comecar">\n'
    '      <div class="wrap">\n'
    '        <div class="section-head reveal">\n'
    '          <h2>Como começar</h2>\n'
    '          <p>Leva menos de um minuto.</p>\n'
    '        </div>\n'
    '        <div class="card reveal" style="max-width:560px;margin:0 auto">\n'
    '          <ol style="margin:0;padding-left:20px;line-height:1.8">\n'
    '            <li>Abra o EAFIT no navegador ou no app e entre na sua conta.</li>\n'
    '            <li>Vá em Perfil › Meu esporte e escolha Caminhada.</li>\n'
    '            <li>Toque em Caminhar para começar com GPS e passos.</li>\n'
    '          </ol>\n'
    '        </div>\n'
    '      </div>\n'
    '    </section>'
) + s[b:]

# ---------- home ----------
H = L + 'index.html'
sub(H, '          <span class="soon-tag">Em breve</span>\n          <h2 translate="no">EAFIT Walk</h2>',
       '          <h2 translate="no">EAFIT Walk</h2>')
sub(H, 'O EAFIT para quem caminha. Deixe seu e-mail e avisamos quando abrir.',
       'O EAFIT para quem caminha: GPS e passos, meta diária, sequência e desafios com amigos. Já está no ar.')
s = load(H)
a = s.index('        <div class="run-countdown reveal" data-launch="2027-01-01T10:00:00-03:00">')
b = s.index('        <div class="section-more reveal">', a)
files[H] = s[:a] + s[b:]
sub(H, '<a class="btn btn-ghost" href="/walk/#avise-me">Entrar na lista de espera</a>',
       '<a class="btn btn-ghost" href="/walk/">Conhecer o EAFIT Walk</a>')

# ---------- /sobre/ ----------
S = L + 'sobre/index.html'
sub(S, 'Gym, Run e Personal, o Walk em breve, como', 'Gym, Run, Personal e Walk, como', 3)
sub(S, 'Para quem caminha. Ainda não abriu: entre na lista de espera e avisamos por e-mail.</p><a class="story-link" href="/walk/#avise-me">Entrar na lista de espera <span',
       'Para quem caminha. Já abriu: escolha Caminhada em Perfil › Meu esporte no app.</p><a class="story-link" href="/walk/">Conhecer o EAFIT Walk <span')

# ---------- inglês ----------
E = L + 'i18n-en.js'
sub(E, '"Conheça o EAFIT: os módulos Gym, Run e Personal, o Walk em breve, como tratamos dados de saúde e como exportar ou excluir sua conta. Fale com a equipe.": "Meet EAFIT: the Gym, Run and Trainer modules, Walk coming soon, how',
       '"Conheça o EAFIT: os módulos Gym, Run, Personal e Walk, como tratamos dados de saúde e como exportar ou excluir sua conta. Fale com a equipe.": "Meet EAFIT: the Gym, Run, Trainer and Walk modules, how')
new = {
    'Walk': 'Walk',
    T_NEW: 'EAFIT Walk: EAFIT for people who walk',
    D_NEW: 'EAFIT Walk is open: walk with GPS and steps, a daily goal, a streak and challenges with friends. Open the app and choose Walking.',
    'Já abriu · EAFIT Walk': 'Now open · EAFIT Walk',
    'Um passo de cada vez. Já abriu.': 'One step at a time. Now open.',
    'Agora tem um EAFIT inteiro para quem caminha: para quem quer começar, para quem já anda todo dia e para quem precisa de um motivo para sair de casa.':
        'There is now a whole EAFIT for people who walk: for those who want to start, for those who already walk every day and for those who need a reason to get out of the house.',
    'Abrir o app': 'Open the app',
    'No app, vá em Perfil › Meu esporte e escolha Caminhada.': 'In the app, go to Profile › My sport and choose Walking.',
    'Leva menos de um minuto.': 'It takes less than a minute.',
    'Abra o EAFIT no navegador ou no app e entre na sua conta.': 'Open EAFIT in your browser or the app and sign in.',
    'Vá em Perfil › Meu esporte e escolha Caminhada.': 'Go to Profile › My sport and choose Walking.',
    'Toque em Caminhar para começar com GPS e passos.': 'Tap Walk to start with GPS and steps.',
    'O EAFIT para quem caminha: GPS e passos, meta diária, sequência e desafios com amigos. Já está no ar.':
        'EAFIT for people who walk: GPS and steps, a daily goal, a streak and challenges with friends. It is live.',
    'Conhecer o EAFIT Walk': 'Discover EAFIT Walk',
    'Para quem caminha. Já abriu: escolha Caminhada em Perfil › Meu esporte no app.':
        'For people who walk. It is open: choose Walking in Profile › My sport in the app.',
}
dict_src = load(E)
lines = []
for k, v in new.items():
    if ('"%s":' % k) in dict_src:
        continue  # já existe (ex.: "Como começar", "Perfil")
    lines.append('   "%s": "%s",' % (k.replace('"', '\\"'), v.replace('"', '\\"')))
anchor = '   "Walk · em breve": "Walk · coming soon",'
sub(E, anchor, anchor + '\n' + '\n'.join(lines))

# traduções que as páginas deixam de usar (o teste de i18n recusa chave sem uso)
ORFAS = [
    'EAFIT Walk vem aí: entre na lista',
    'Vem aí o EAFIT Walk, o EAFIT para quem caminha. Deixe seu e-mail e a gente avisa no dia em que abrir.',
    'Em breve · EAFIT Walk', 'Um passo de cada vez. Vem aí.',
    'Estamos preparando um EAFIT inteiro para quem caminha: para quem quer começar, para quem já anda todo dia e para quem precisa de um motivo para sair de casa.',
    'Seja avisado no dia em que abrir', 'Deixe seu e-mail. Sem spam, só esse aviso.', 'Você já usa o EAFIT com',
    'Entrar na lista com esta conta', 'Nome (opcional)', 'Quero ser avisado',
    'Usamos seu e-mail só para avisar do lançamento do EAFIT Walk. Detalhes na', 'Walk · em breve', 'Em breve',
    'O EAFIT para quem caminha. Deixe seu e-mail e avisamos quando abrir.', 'Entrar na lista de espera',
    'Para quem caminha. Ainda não abriu: entre na lista de espera e avisamos por e-mail.',
    'dias', 'horas', 'minutos', 'segundos',
    'O EAFIT Walk abre para todos em 1º de janeiro de 2027, às 10h',
    'A abertura do EAFIT Walk está acontecendo. Atualize o app e escolha Caminhada em Perfil › Meu esporte.',
    'O EAFIT Walk ainda não abriu. Os botões de teste desta página levam ao EAFIT Gym e ao EAFIT Run, que já estão no ar.',
]
out = []
removed = 0
for line in load(E).split('\n'):
    if any(line.startswith('   "%s": ' % k) for k in ORFAS):
        removed += 1
        continue
    out.append(line)
if removed != len(ORFAS):
    sys.exit('ERRO: removi %d chaves do dicionário, esperava %d' % (removed, len(ORFAS)))
files[E] = '\n'.join(out)

# ---------- teste ----------
T = 'scripts/build-site.test.js'
sub(T, "  it('o Walk fica em breve, com contagem até a abertura e sem teste grátis do Walk', () => {\n"
       "    const walk = read('walk/index.html');\n"
       "    expect(walk).toContain('walk-waitlist-form');\n"
       "    expect(walk).toContain('data-launch=\"2027-01-01T10:00:00-03:00\"');\n"
       "  });",
       "  it('o Walk já abriu: sem contagem, sem lista de espera e sem \"em breve\" no site', () => {\n"
       "    const walk = read('walk/index.html');\n"
       "    expect(walk).toContain('Perfil › Meu esporte');\n"
       "    expect(walk).not.toContain('data-launch');\n"
       "    expect(walk).not.toContain('walk-waitlist-form');\n"
       "    for (const p of [...handPages, '404.html']) expect(read(p), p).not.toContain('Walk · em breve');\n"
       "  });")

for rel, text in files.items():
    with io.open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='') as f:
        f.write(text.replace('\n', '\r\n') if rel in crlf else text)
print('Pronto: %d arquivo(s) alterado(s). Rode os testes e confira /walk/, a home e /sobre/.' % len(files))
