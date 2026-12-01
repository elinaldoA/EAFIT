"""Gera os ícones do app Android a partir de public/icon-maskable-512.png.

Uso (na pasta app-react): python scripts/gen-android-icons.py [--natal]
Com --natal a figura ganha o gorro de Papai Noel igual ao do logo do app (ícone do launcher e
splash; o ícone da notificação do GPS continua sem). Sem a flag, volta ao normal.
Escreve em android/app/src/main/res: ícone adaptativo (fundo + figura), ícones
legados (quadrado e redondo), splash e o ícone monocromático da notificação do GPS.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android/app/src/main/res'
SRC = Image.open(ROOT / 'public/icon-maskable-512.png').convert('RGB')
BG = SRC.getpixel((5, 5))  # (24, 24, 27)
ORANGE = (250, 132, 43)


def figure_rgba():
    """Figura laranja com fundo transparente (alfa pela distância ao fundo)."""
    out = Image.new('RGBA', SRC.size)
    px, dst = SRC.load(), out.load()
    span = sum((o - b) ** 2 for o, b in zip(ORANGE, BG)) ** 0.5
    for y in range(SRC.height):
        for x in range(SRC.width):
            p = px[x, y]
            d = sum((a - b) ** 2 for a, b in zip(p, BG)) ** 0.5
            a = max(0, min(1, d / span))
            dst[x, y] = (*ORANGE, round(a * 255)) if a > 0.02 else (0, 0, 0, 0)
    return out


FIG = figure_rgba()
CROP_PLAIN = FIG.crop(FIG.getbbox())
NATAL = '--natal' in sys.argv
if NATAL:
    # Igual ao logo do app no Natal (styles/season.css): o ícone (quadrado escuro com
    # a figura) menor e o gorro de pelúcia (src/assets/santa-hat.webp) por cima do
    # topo, passando da borda do quadrado, com o pompom pendendo à esquerda. O fundo
    # do ícone adaptativo fica transparente nesse modo (ver values/ic_launcher_background.xml),
    # senão o gorro seria cortado pela borda do quadrado.
    T = 400
    tile = SRC.convert('RGBA').resize((T, T), Image.LANCZOS)
    rm = Image.new('L', (T, T), 0)
    ImageDraw.Draw(rm).rounded_rectangle((0, 0, T - 1, T - 1), radius=round(T * .24), fill=255)
    tile.putalpha(rm)
    hw = round(T * 1.25)
    hat = Image.open(ROOT / 'src/assets/santa-hat.webp').convert('RGBA')
    hat = hat.resize((hw, round(hw * hat.height / hat.width)), Image.LANCZOS)
    ox, oy = round(T * .26), round(T * .62)
    comp = Image.new('RGBA', (ox + T, oy + T), (0, 0, 0, 0))
    comp.alpha_composite(tile, (ox, oy))
    comp.alpha_composite(hat, (0, 0))
    FIG = comp
BOX = FIG.getbbox()  # só a figura, sem a margem
CROP = FIG.crop(BOX)
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def put(path, img):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def centered(canvas_size, fig, width_ratio, color=None):
    w, h = canvas_size
    tw = round(min(w, h) * width_ratio)
    th = round(tw * fig.height / fig.width)
    f = fig.resize((tw, th), Image.LANCZOS)
    if color:
        solid = Image.new('RGBA', f.size, (*color, 255))
        solid.putalpha(f.getchannel('A'))
        f = solid
    base = Image.new('RGBA', canvas_size, (*BG, 255) if color is None and False else (0, 0, 0, 0))
    base.alpha_composite(f, ((w - tw) // 2, (h - th) // 2))
    return base


for name, d in DENS.items():
    # adaptativo: 108dp, figura dentro da zona segura (cerca de 50% da largura)
    fg = centered((round(108 * d),) * 2, CROP, 0.46 if NATAL else 0.50)
    put(RES / f'mipmap-{name}/ic_launcher_foreground.png', fg)
    # legado: 48dp, quadrado com cantos arredondados e redondo
    s = round(48 * d)
    tile = Image.new('RGBA', (s, s), (0, 0, 0, 0) if NATAL else (*BG, 255))
    tile.alpha_composite(centered((s, s), CROP, 0.66 if NATAL else 0.62))
    sq = tile.copy()
    rd = tile.copy()
    if not NATAL:  # no Natal o gorro passa da borda, então não leva máscara
        m = Image.new('L', (s, s), 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, s - 1, s - 1), radius=round(s * 0.18), fill=255)
        sq.putalpha(m)
        m = Image.new('L', (s, s), 0)
        ImageDraw.Draw(m).ellipse((0, 0, s - 1, s - 1), fill=255)
        rd.putalpha(m)
    put(RES / f'mipmap-{name}/ic_launcher.png', sq)
    put(RES / f'mipmap-{name}/ic_launcher_round.png', rd)
    # notificação: 24dp, silhueta branca sobre transparente
    put(RES / f'drawable-{name}/ic_tracking.png', centered((round(24 * d),) * 2, CROP_PLAIN, 0.92, color=(255, 255, 255)))

# splash: fundo escuro com a figura ao centro
SPLASH = {'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}
for name, (w, h) in SPLASH.items():
    for folder, size in ((f'drawable-port-{name}', (w, h)), (f'drawable-land-{name}', (h, w))):
        img = Image.new('RGBA', size, (*BG, 255))
        img.alpha_composite(centered(size, CROP, (0.36 if size[0] < size[1] else 0.24) if NATAL else (0.34 if size[0] < size[1] else 0.22)))
        put(RES / folder / 'splash.png', img.convert('RGB'))
NL = chr(10)
BGXML = NL.join(['<?xml version="1.0" encoding="utf-8"?>', '<resources>', '    <color name="ic_launcher_background">COR</color>', '</resources>', ''])
(RES / 'values/ic_launcher_background.xml').write_text(BGXML.replace('COR', '#00000000' if NATAL else '#18181B'), encoding='utf-8')
put(RES / 'drawable/splash.png', Image.new('RGBA', (480, 800), (*BG, 255)).convert('RGB'))
print('ok', BG, BOX)
