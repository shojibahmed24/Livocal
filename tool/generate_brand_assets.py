"""Generate the Livocal mark (gradient tile + L + side voice dot).

The dot sits to the right of the L's bar with a small gap, vertically aligned
with the bar. Every app icon, splash and PWA icon comes from this geometry.

Run from the repo root:
    py tool/generate_brand_assets.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "brand"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
PWA = ROOT / "backend" / "public" / "pwa"

PRIMARY = (0x5B, 0x6C, 0xF9)
ACCENT = (0x00, 0xD4, 0xC8)
WHITE = (255, 255, 255, 255)
SS = 4  # supersampling for smooth edges

# Normalized geometry inside the tile.
STEM = (0.2433, 0.2700, 0.3900, 0.7267)
BAR = (0.2433, 0.5800, 0.5900, 0.7267)
DOT = (0.69335, 0.68335, 0.07335)
TILE_RADIUS = 0.26


def gradient(size: int) -> Image.Image:
    small = Image.new("RGB", (256, 256))
    px = small.load()
    for y in range(256):
        for x in range(256):
            t = (x + y) / 510.0
            px[x, y] = tuple(
                round(PRIMARY[i] + (ACCENT[i] - PRIMARY[i]) * t)
                for i in range(3)
            )
    return small.resize((size, size), Image.Resampling.BICUBIC).convert("RGBA")


def tile(size: int, circular: bool = False) -> Image.Image:
    s = size * SS
    grad = gradient(s)
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if circular:
        md.ellipse((0, 0, s - 1, s - 1), fill=255)
    else:
        md.rounded_rectangle(
            (0, 0, s - 1, s - 1), radius=round(TILE_RADIUS * s), fill=255
        )

    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    image.paste(grad, (0, 0), mask)
    draw = ImageDraw.Draw(image)

    def rect(box):
        draw.rectangle(
            (round(box[0] * s), round(box[1] * s),
             round(box[2] * s), round(box[3] * s)),
            fill=WHITE,
        )

    rect(STEM)
    rect(BAR)
    cx, cy, r = DOT
    draw.ellipse(
        ((cx - r) * s, (cy - r) * s, (cx + r) * s, (cy + r) * s),
        fill=WHITE,
    )
    return image.resize((size, size), Image.Resampling.LANCZOS)


def canvas(size: int, tile_ratio: float, circular: bool = False) -> Image.Image:
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mark_size = max(1, round(size * tile_ratio))
    mark = tile(mark_size, circular=circular)
    offset = (size - mark_size) // 2
    out.alpha_composite(mark, (offset, offset))
    return out


def save(path: Path, image: Image.Image) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)
    print(f"wrote {path}")


def main() -> None:
    # Master assets.
    save(ASSETS / "app_icon.png", tile(1024))
    save(ASSETS / "app_icon_foreground.png", canvas(1024, 575 / 1024))
    save(ASSETS / "splash_mark.png", canvas(1024, 841 / 1024))
    save(ASSETS / "android12_splash.png", canvas(1152, 600 / 1152))

    # Android 12 splash icons (same proportions as the previous assets).
    splash_12 = {
        "mdpi": 288, "hdpi": 432, "xhdpi": 576,
        "xxhdpi": 864, "xxxhdpi": 1152,
    }
    for density, size in splash_12.items():
        image = canvas(size, 600 / 1152)
        save(RES / f"drawable-{density}" / "android12splash.png", image)
        save(RES / f"drawable-night-{density}" / "android12splash.png", image)

    # Pre-Android-12 splash image.
    splash_legacy = {
        "mdpi": 256, "hdpi": 384, "xhdpi": 512,
        "xxhdpi": 768, "xxxhdpi": 1024,
    }
    for density, size in splash_legacy.items():
        image = canvas(size, 841 / 1024)
        save(RES / f"drawable-{density}" / "splash.png", image)
        save(RES / f"drawable-night-{density}" / "splash.png", image)

    # Adaptive-icon foreground.
    foreground = {
        "": 432, "mdpi": 108, "hdpi": 162,
        "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432,
    }
    for density, size in foreground.items():
        folder = "drawable" if density == "" else f"drawable-{density}"
        save(RES / folder / "ic_launcher_foreground.png",
             canvas(size, 243 / 432))

    # Legacy launcher icons + round icons + alternate launcher icon.
    launcher = {"mdpi": 48, "hdpi": 72, "xhdpi": 96,
                "xxhdpi": 144, "xxxhdpi": 192}
    for density, size in launcher.items():
        save(RES / f"mipmap-{density}" / "ic_launcher.png", tile(size))
        save(RES / f"mipmap-{density}" / "ic_launcher_round.png",
             tile(size, circular=True))
        save(RES / f"mipmap-{density}" / "launcher_icon.png",
             canvas(size, 157 / 192))

    # PWA icons used by the website manifest.
    save(PWA / "icon-192.png", tile(192))
    save(PWA / "icon-512.png", tile(512))


if __name__ == "__main__":
    main()
