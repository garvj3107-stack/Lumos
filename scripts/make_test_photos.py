"""Create a small synthetic test library. Usage: python make_test_photos.py [folder]"""
import random, shutil, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

def scene(seed):
    r = random.Random(seed)
    im = Image.new("RGB", (1600, 1200), tuple(r.randrange(40, 215) for _ in range(3)))
    d = ImageDraw.Draw(im)
    for _ in range(60):
        x, y, s = r.randrange(1500), r.randrange(1100), r.randrange(30, 280)
        shape = d.ellipse if r.random() < .5 else d.rectangle
        shape([x, y, x + s, y + s], fill=tuple(r.randrange(256) for _ in range(3)))
    return im

def save(im, path, when):
    exif = Image.Exif()
    exif[306] = when                          # DateTime
    exif.get_ifd(0x8769)[36867] = when        # DateTimeOriginal
    im.save(path, quality=92, exif=exif)

out = Path(sys.argv[1] if len(sys.argv) > 1 else "test_photos")
out.mkdir(parents=True, exist_ok=True)
if any(out.iterdir()):
    sys.exit(f"{out} is not empty; choose a new folder")

for day, date in enumerate(["2026:03:14", "2026:07:02"]):
    for i in range(5):
        im, t = scene(day * 10 + i), f"{date} 10:{i*5:02d}:00"
        base = out / f"day{day+1}_{i}.jpg"
        save(im, base, t)
        if i == 0:
            shutil.copy2(base, out / f"day{day+1}_exact_copy.jpg")
            save(im.resize((800, 600)), out / f"day{day+1}_resized.jpg", t)
            save(im.filter(ImageFilter.GaussianBlur(7)), out / f"day{day+1}_blurred.jpg", t)
            save(ImageEnhance.Brightness(im).enhance(.2), out / f"day{day+1}_dark.jpg", t)
(out / "corrupt.jpg").write_bytes(b"not an image")
print(f"Created {len(list(out.iterdir()))} files in {out}")
