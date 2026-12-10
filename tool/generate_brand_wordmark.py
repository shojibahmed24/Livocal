"""Generate the Livocal splash wordmark from the app's Manrope font.

Run from the repo root:
    py tool/generate_brand_wordmark.py

Requires Pillow (`py -m pip install --user pillow`).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "assets" / "fonts" / "Manrope-Variable.ttf"
ASSETS = ROOT / "assets" / "brand"
RES = ROOT / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi"
SIZE = (800, 200)
FONT_SIZE = 100
BASELINE = 140
ACCENT = "#00D4C8"
LIGHT_FOREGROUND = "#0F172A"


def wordmark(foreground: str) -> Image.Image:
    image = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(FONT), FONT_SIZE)
    try:
        font.set_variation_by_name("ExtraBold")
    except Exception:
        pass

    li = "Li"
    vocal = "vocal"
    li_width = draw.textlength(li, font=font)
    vocal_width = draw.textlength(vocal, font=font)
    # Match the app's tight wordmark kerning; no space between Li and vocal.
    gap = -2
    total = li_width + vocal_width + gap
    x = (SIZE[0] - total) / 2

    draw.text((x, BASELINE), li, font=font, fill=foreground, anchor="ls")
    draw.text(
        (x + li_width + gap, BASELINE),
        vocal,
        font=font,
        fill=ACCENT,
        anchor="ls",
    )
    return image


def main() -> None:
    dark = wordmark("#FFFFFF")
    light = wordmark(LIGHT_FOREGROUND)

    targets = [
        (ASSETS / "android12branding_dark.png", dark),
        (ASSETS / "android12branding_light.png", light),
        (ASSETS / "android12branding.png", dark),
        (RES / "android12branding_dark.png", dark),
        (RES / "android12branding_light.png", light),
        (RES / "android12branding.png", dark),
    ]
    for path, image in targets:
        path.parent.mkdir(parents=True, exist_ok=True)
        image.save(path)
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
