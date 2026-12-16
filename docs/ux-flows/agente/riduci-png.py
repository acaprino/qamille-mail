"""Reduces the screenshots of docs/ux-flows to 256 colours before a commit: about a third of the size, same picture.

    python docs/ux-flows/agente/riduci-png.py              every screenshot
    python docs/ux-flows/agente/riduci-png.py posta-leggere  those of the named flows

Needs Pillow (pip install pillow). run.mjs writes full PNGs: run this after it.
"""
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent / "screenshot"
flows = sys.argv[1:]
folders = [root / name for name in flows] if flows else sorted(p for p in root.iterdir() if p.is_dir())
before = after = 0
for folder in folders:
    for file in sorted(folder.glob("*.png")):
        image = Image.open(file)
        if image.mode == "P":
            continue  # already reduced
        before += file.stat().st_size
        # 256 colours without dithering keeps text sharp and the accent and label colours right (128 turns small dots grey).
        image.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(file, optimize=True)
        after += file.stat().st_size
if before:
    print(f"{before // 1024} KB -> {after // 1024} KB")
