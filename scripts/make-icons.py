"""Icônes de l'appli : cavalier blanc sur fond vert chess.com.
   python scripts/make-icons.py  ->  public/icons/*.png
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)
knight = Image.open(ROOT / "public" / "pieces" / "wN.png").convert("RGBA")
GREEN = (129, 182, 76, 255)
SHADOW = (69, 117, 60, 255)
DARK = (49, 46, 43, 255)


def icon(size: int, maskable: bool, rounded: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), GREEN if maskable else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if not maskable:
        r = int(size * 0.22) if rounded else 0
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=SHADOW)
        d.rounded_rectangle([0, 0, size - 1, int(size * 0.94)], radius=r, fill=GREEN)
    # zone sûre des icônes masquables : 80 % du diamètre
    k = int(size * (0.62 if maskable else 0.78))
    pc = knight.resize((k, k), Image.LANCZOS)
    shadow = Image.new("RGBA", pc.size, (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 70), mask=pc.split()[3])
    x = (size - k) // 2
    y = (size - k) // 2 - int(size * 0.02)
    img.alpha_composite(shadow, (x, y + max(2, size // 64)))
    img.alpha_composite(pc, (x, y))
    return img


for s in (192, 512):
    icon(s, False, True).save(OUT / f"icon-{s}.png")
    icon(s, True, False).save(OUT / f"maskable-{s}.png")
apple = icon(180, True, False)
bg = Image.new("RGBA", apple.size, DARK)
bg.alpha_composite(apple)
bg.convert("RGB").save(OUT / "apple-touch-icon.png")
icon(64, False, True).save(OUT / "favicon-64.png")
print("icônes :", ", ".join(sorted(p.name for p in OUT.iterdir())))
