"""Generate opaque iOS App Store and web/PWA icon + splash assets from a single source."""

from pathlib import Path
import xml.etree.ElementTree as ET
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE_PNG = ROOT / "assets" / "app-icon-source.png"
SVG_PATH = ROOT / "public" / "icons" / "icon.svg"

APPICON_OUT = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset" / "AppIcon-512@2x.png"
SPLASH_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "Splash.imageset"
SPLASH_FILES = [
    SPLASH_DIR / "splash-2732x2732.png",
    SPLASH_DIR / "splash-2732x2732-1.png",
    SPLASH_DIR / "splash-2732x2732-2.png",
]
WEB_ICON_TARGETS = [
    (ROOT / "public" / "icons" / "apple-touch-icon.png", 180),
    (ROOT / "public" / "icons" / "icon-192.png", 192),
    (ROOT / "public" / "icons" / "icon-512.png", 512),
]
BG_COLOR = (13, 13, 18)  # #0d0d12


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    h = value.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def render_svg_icon(size: int) -> Image.Image:
    tree = ET.parse(SVG_PATH)
    svg = tree.getroot()
    view_box = svg.attrib.get("viewBox", "0 0 16 16").split()
    vb_w = int(float(view_box[2]))
    vb_h = int(float(view_box[3]))

    base = Image.new("RGB", (vb_w, vb_h), BG_COLOR)
    draw = ImageDraw.Draw(base)
    for elem in svg:
        if elem.tag.split("}")[-1] != "rect":
            continue
        x = int(float(elem.attrib.get("x", "0")))
        y = int(float(elem.attrib.get("y", "0")))
        w = int(float(elem.attrib.get("width", str(vb_w))))
        h = int(float(elem.attrib.get("height", str(vb_h))))
        fill = elem.attrib.get("fill", "#0d0d12")
        draw.rectangle([x, y, x + w - 1, y + h - 1], fill=hex_to_rgb(fill))

    return base.resize((size, size), Image.Resampling.NEAREST)


def load_master_icon() -> tuple[Image.Image, str]:
    if SOURCE_PNG.exists():
        im = Image.open(SOURCE_PNG).convert("RGB")
        if im.size != (1024, 1024):
            im = im.resize((1024, 1024), Image.Resampling.LANCZOS)
        return im, str(SOURCE_PNG.relative_to(ROOT))
    if SVG_PATH.exists():
        return render_svg_icon(1024), str(SVG_PATH.relative_to(ROOT))
    raise FileNotFoundError(f"Missing icon source: {SOURCE_PNG} and {SVG_PATH}")


def make_splash(master: Image.Image) -> Image.Image:
    splash_size = 2732
    logo_size = 640
    splash = Image.new("RGB", (splash_size, splash_size), BG_COLOR)
    logo = master.resize((logo_size, logo_size), Image.Resampling.LANCZOS)

    mask = Image.new("L", (logo_size, logo_size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, logo_size - 1, logo_size - 1], radius=142, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1))

    offset = (splash_size - logo_size) // 2
    splash.paste(logo, (offset, offset), mask)
    return splash


def main() -> None:
    master, source_label = load_master_icon()
    print(f"Using source: {source_label}")

    APPICON_OUT.parent.mkdir(parents=True, exist_ok=True)
    master.save(APPICON_OUT, format="PNG", optimize=True)
    print(f"Generated {APPICON_OUT.relative_to(ROOT)} ({master.size[0]}x{master.size[1]}, mode={master.mode})")

    splash = make_splash(master)
    SPLASH_DIR.mkdir(parents=True, exist_ok=True)
    for out_path in SPLASH_FILES:
        splash.save(out_path, format="PNG", optimize=True)
        print(f"Generated {out_path.relative_to(ROOT)} ({splash.size[0]}x{splash.size[1]}, mode={splash.mode})")

    for out_path, size in WEB_ICON_TARGETS:
        resized = master.resize((size, size), Image.Resampling.LANCZOS)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        resized.save(out_path, format="PNG", optimize=True)
        print(f"Generated {out_path.relative_to(ROOT)} ({size}x{size}, mode={resized.mode})")


if __name__ == "__main__":
    main()
