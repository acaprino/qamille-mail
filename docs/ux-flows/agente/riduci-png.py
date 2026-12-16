"""Reduces the screenshots of docs/ux-flows to 256 colours before a commit: about a third of the size, lossy colour conversion.

    python docs/ux-flows/agente/riduci-png.py              every screenshot
    python docs/ux-flows/agente/riduci-png.py posta-leggere  those of the named flows

Needs Pillow (pip install pillow). run.mjs writes full PNGs: run this after it.
"""
import re
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image


def reduce_png(file: Path) -> tuple[int, int]:
    if file.is_symlink() or not file.is_file():
        raise ValueError(f"Not a regular screenshot: {file}")
    before = file.stat().st_size
    with Image.open(file) as image:
        if image.format != "PNG":
            raise ValueError(f"Invalid PNG: {file}")
        if image.mode == "P" or "A" in image.getbands() or "transparency" in image.info:
            return 0, 0
        size = image.size
        reduced = image.convert("RGB").quantize(
            colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
        )
    with NamedTemporaryFile(dir=file.parent, delete=False) as handle:
        temp = Path(handle.name)
    try:
        reduced.save(temp, format="PNG", optimize=True)
        with Image.open(temp) as check:
            check.load()
            if check.size != size or check.format != "PNG":
                raise ValueError(f"Invalid output for {file}")
        after = temp.stat().st_size
        if after >= before:
            return 0, 0
        temp.chmod(file.stat().st_mode)
        temp.replace(file)
        return before, after
    finally:
        temp.unlink(missing_ok=True)


def main(names: list[str]) -> None:
    root = Path(__file__).resolve().parent.parent / "screenshot"
    if root.is_symlink() or root.resolve() != root:
        raise ValueError(f"Refusing redirected directory: {root}")
    folders = []
    for name in names or sorted(p.name for p in root.iterdir() if p.is_dir()):
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name):
            raise ValueError(f"Invalid flow: {name}")
        folder = root / name
        if not folder.is_dir() or folder.is_symlink() or folder.resolve() != folder:
            raise ValueError(f"Invalid directory: {folder}")
        folders.append(folder)
    before = after = 0
    for folder in folders:
        for file in sorted(folder.glob("*.png")):
            old, new = reduce_png(file)
            before += old
            after += new
    if before:
        print(f"{before // 1024} KB -> {after // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
