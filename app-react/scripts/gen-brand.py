"""Gera todos os ícones e logos do EAFIT a partir de brand/eafit-natal.png.

Uso (na pasta app-react): python scripts/gen-brand.py [--natal]

Da imagem saem três peças: a figura laranja, o quadrado preto e o gorro.

- Sempre sem gorro (no Natal o app, o site e o painel desenham o gorro por CSS e
  trocam o favicon sozinhos): logos das telas, favicon.*, icon.svg, santa-hat.webp,
  favicon-natal.png, icon-192-natal.png (e-mails) e os logos de Natal das redes.
- Mudam com --natal (arquivos fixos, rodar de novo sem a flag depois de 26/12):
  ícones do PWA, apple-touch-icon, og-image e os ícones/splash do Android.
"""
import base64
import io
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
REPO = ROOT.parent
PUB = ROOT / 'public'
ADMIN = REPO / 'app-admin'
RES = ROOT / 'android/app/src/main/res'
NATAL = '--natal' in sys.argv

BG = (12, 12, 12)        # preto do quadrado
PAGE = (14, 14, 18)      # fundo das telas (splash, og-image)
RADIUS = 0.17            # canto arredondado, em fração do lado
# Quadrado preto dentro da imagem original: canto superior esquerdo e lado.
TX, TY, T = 305, 377, 813

src = Image.open(ROOT / 'brand/eafit-natal.png').convert('RGBA')
src.putalpha(src.getchannel('A').point(lambda a: 0 if a < 8 else 255 if a >= 248 else a))


def extract():
    """Separa a figura laranja e o gorro."""
    px = src.load()
    w, h = src.size
    fig = Image.new('RGBA', src.size)
    hat = Image.new('RGBA', src.size)
    fp, hp = fig.load(), hat.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a:
                continue
            orange = r > 24 and 0.25 * r < g < 0.7 * r and b < 0.3 * r + 8
            if x < 285 or y < 455:  # fora do quadrado só existe gorro
                hp[x, y] = (r, g, b, a)
            elif (y < 700 or x < 372) and not orange:  # sobre o quadrado: veludo e pelúcia
                red = r > 45 and g < 0.25 * r
                k = (r - 45) / 60 if red else (min(r, g, b) - 75) / 70  # cinza escuro é o quadrado
                if k > 0:
                    hp[x, y] = (r, g, b, round(a * min(1.0, k)))
            if orange and 400 < x < 1100 and 540 < y < 1090:
                fp[x, y] = (255, 110, 0, round(a * min(1.0, r / 245)))
    return fig.crop(fig.getbbox()), hat


FIG, HAT_FULL = extract()
FULL = src.crop(src.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox())  # logo com gorro


def mask(size, shape='round'):
    big = size * 4
    m = Image.new('L', (big, big), 0)
    d = ImageDraw.Draw(m)
    if shape == 'circle':
        d.ellipse((0, 0, big - 1, big - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=round(big * RADIUS), fill=255)
    return m.resize((size, size), Image.LANCZOS)


def fit(img, w, h):
    k = min(w / img.width, h / img.height)
    return img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)


def tile(size, ratio=0.76, shape=None):
    """Quadrado preto com a figura. shape: None (cheio), 'round' ou 'circle'."""
    base = Image.new('RGBA', (1024, 1024), (*BG, 255))
    f = fit(FIG, round(1024 * ratio), 1024)
    base.alpha_composite(f, ((1024 - f.width) // 2, round((1024 - f.height) * 0.54)))
    out = base.resize((size, size), Image.LANCZOS)
    if shape:
        out.putalpha(mask(size, shape))
    return out


def on_canvas(img, w, h, ratio_w, ratio_h=None, color=(0, 0, 0, 0)):
    base = Image.new('RGBA', (w, h), color)
    f = fit(img, round(w * ratio_w), round(h * (ratio_h or ratio_w)))
    base.alpha_composite(f, ((w - f.width) // 2, (h - f.height) // 2))
    return base


def save(img, path, **kw):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, **kw)


def svg(img):
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    data = base64.b64encode(buf.getvalue()).decode()
    n = img.width
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}">'
            f'<image href="data:image/png;base64,{data}" width="{n}" height="{n}"/></svg>\n')


# ---------- sempre iguais ----------
# Gorro sozinho, em tela quadrada com a largura dele. O CSS posiciona essa tela sobre o
# logo com left -36.5%, top -46.4% e width 143.9% do lado do quadrado.
side = 1170
hat = Image.new('RGBA', (side, side))
hat.alpha_composite(HAT_FULL.crop((8, 0, min(HAT_FULL.width, 8 + side), side)))
hat = hat.resize((384, 384), Image.LANCZOS)
for p in (ROOT / 'src/assets', ADMIN / 'src/assets', PUB / 'landing/assets', PUB):
    save(hat, p / 'santa-hat.webp', quality=90, method=6)

for p in (ROOT / 'src/assets', ADMIN / 'src/assets'):
    save(tile(640, shape='round'), p / 'logo-mark.png', optimize=True)
save(tile(256).convert('RGB'), ROOT / 'src/assets/app-icon.webp', quality=92, method=6)
save(tile(192).convert('RGB'), PUB / 'icon-192.webp', quality=92, method=6)

favicon = tile(256, ratio=0.86, shape='round')  # figura maior: some em 16 px
for p in (PUB, ADMIN / 'public'):
    save(favicon.resize((64, 64), Image.LANCZOS), p / 'favicon.png', optimize=True)
    save(favicon, p / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
    (p / 'favicon.svg').write_text(svg(favicon), encoding='utf-8')
    save(on_canvas(FULL, 96, 96, 1), p / 'favicon-natal.png', optimize=True)
(PUB / 'icon.svg').write_text(svg(tile(256, shape='round')), encoding='utf-8')

# E-mails em dezembro: exibido em 62x78.
mail = Image.new('RGBA', (246, 311))
f = fit(FULL, 246, 311)
mail.alpha_composite(f, ((246 - f.width) // 2, 311 - f.height))
save(mail, PUB / 'icon-192-natal.png', optimize=True)

social = PUB / 'landing/img/marketing/logos-natal'
rect = fit(FULL, 1600, 1600)
save(rect, social / 'eafit-logo-natal-transparente.png', optimize=True)
save(on_canvas(FULL, 1080, 1080, 0.92), social / 'eafit-logo-natal-transparente-quadrado-1080.png', optimize=True)

# ---------- ícones fixos (mudam com --natal) ----------
for n in (48, 72, 96, 144, 192, 512):
    img = on_canvas(FULL, n, n, 1) if NATAL else tile(n, shape='round')
    save(img, PUB / f'icon-{n}.png', optimize=True)
for n in (192, 512):  # maskable: tudo dentro do círculo central de 80%
    img = on_canvas(FULL, n, n, 0.62, color=(*PAGE, 255)) if NATAL else tile(n, ratio=0.62)
    save(img.convert('RGB'), PUB / f'icon-maskable-{n}.png', optimize=True)
for p in (PUB, ADMIN / 'public'):  # o iOS não aceita transparência
    img = on_canvas(FULL, 180, 180, 0.9, color=(*PAGE, 255)) if NATAL else tile(180)
    save(img.convert('RGB'), p / 'apple-touch-icon.png', optimize=True)


def font(name, size):
    for candidate in (f'C:/Windows/Fonts/{name}.ttf', f'{name}.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


og = Image.new('RGBA', (1200, 630), (*PAGE, 255))
if NATAL:
    f = fit(FULL, 390, 420)
    og.alpha_composite(f, (70, 95))
else:
    og.alpha_composite(tile(300, shape='round'), (120, 150))
d = ImageDraw.Draw(og)
d.text((490, 175), 'EAFIT', font=font('segoeuib', 110), fill=(255, 255, 255))
d.text((494, 322), 'Seu treino, sempre com você', font=font('segoeui', 40), fill=(228, 228, 231))
d.text((494, 394), 'Plano personalizado · cargas · recordes · água', font=font('segoeui', 28), fill=(161, 161, 170))
d.rectangle((0, 600, 1200, 630), fill=(255, 122, 26))
save(og.convert('RGB'), PUB / 'og-image.png', optimize=True)

# ---------- Android ----------
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
white = Image.new('RGBA', FIG.size, (255, 255, 255, 255))
white.putalpha(FIG.getchannel('A'))
for name, k in DENS.items():
    n = round(108 * k)  # adaptativo: 108dp, desenho dentro da zona segura
    fg = on_canvas(FULL, n, n, 0.52, 0.56) if NATAL else on_canvas(FIG, n, n, 0.52)
    save(fg, RES / f'mipmap-{name}/ic_launcher_foreground.png')
    s = round(48 * k)
    sq = on_canvas(FULL, s, s, 0.96) if NATAL else tile(s, ratio=0.72, shape='round')
    rd = on_canvas(FULL, s, s, 0.80) if NATAL else tile(s, ratio=0.66, shape='circle')
    save(sq, RES / f'mipmap-{name}/ic_launcher.png')
    save(rd, RES / f'mipmap-{name}/ic_launcher_round.png')
    # notificação do GPS: silhueta branca
    save(on_canvas(white, round(24 * k), round(24 * k), 0.96), RES / f'drawable-{name}/ic_tracking.png')

SPLASH = {'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}
for name, (w, h) in SPLASH.items():
    for folder, (sw, sh) in ((f'drawable-port-{name}', (w, h)), (f'drawable-land-{name}', (h, w))):
        base = Image.new('RGBA', (sw, sh), (*PAGE, 255))
        short = min(sw, sh)
        logo = fit(FULL, round(short * 0.46), round(short * 0.52)) if NATAL else tile(round(short * 0.34), shape='round')
        base.alpha_composite(logo, ((sw - logo.width) // 2, (sh - logo.height) // 2))
        save(base.convert('RGB'), RES / folder / 'splash.png')
save(Image.new('RGB', (480, 800), PAGE), RES / 'drawable/splash.png')

# No Natal o fundo do ícone adaptativo é transparente, senão o launcher corta o gorro.
color = '#00000000' if NATAL else '#0C0C0C'
(RES / 'values/ic_launcher_background.xml').write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
    f'    <color name="ic_launcher_background">{color}</color>\n</resources>\n', encoding='utf-8')
print('ok', 'natal' if NATAL else 'normal', FIG.size, FULL.size)
