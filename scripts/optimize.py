"""Make the scraped media light to load. Safe to re-run; it only redoes what changed.

Usage: python3 -I scripts/optimize.py   (run from the project root, needs cwebp)

- Re-encodes files saved as .webp that are really JPEG or PNG (Dribbble ignores
  ?format=webp&resize= on some old uploads).
- Writes grid thumbnails, media/<id>/thumb-<width>.webp, from each cover.
- Records every image's width and height in src/shots.json, so pages reserve
  the space before the image arrives.
"""
import json, pathlib, struct, subprocess

ROOT = pathlib.Path.cwd()
PUBLIC = ROOT / "public"
SHOTS = ROOT / "src" / "shots.json"
THUMB_WIDTHS = (640, 1200)

def cwebp(src, dest, *args):
    subprocess.run(["cwebp", "-quiet", "-metadata", "none", *args, str(src), "-o", str(dest)], check=True)

def is_webp(path):
    head = path.read_bytes()[:12]
    return head[:4] == b"RIFF" and head[8:] == b"WEBP"

def size(path):
    """Width and height from the file header: WebP, JPEG or GIF."""
    data = path.read_bytes()
    if data[:4] == b"RIFF":
        chunk = data[12:16]
        if chunk == b"VP8 ":
            w, h = struct.unpack("<HH", data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if chunk == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if chunk == b"VP8X":
            return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    if data[:3] == b"GIF":
        return struct.unpack("<HH", data[6:10])
    if data[:2] == b"\xff\xd8":
        i = 2
        while i < len(data):
            marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + length
    raise ValueError(f"unknown image format: {path}")

def main():
    shots = json.loads(SHOTS.read_text())
    for shot in shots:
        images = [b for b in shot["blocks"] if b["type"] == "image"]
        for path in {PUBLIC / shot["cover"], *(PUBLIC / b["src"] for b in images)}:
            if path.suffix == ".webp" and not is_webp(path):
                # Same width limit the scraper asks Dribbble for.
                fit = ["-resize", "1800", "0"] if size(path)[0] > 1800 else []
                cwebp(path, path, "-q", "85", *fit)
                print(f"re-encoded {path.relative_to(ROOT)}")
        cover = PUBLIC / shot["cover"]
        shot["thumbs"] = []
        # Never upscale: a small cover gives fewer, smaller thumbnails.
        for width in sorted({min(w, size(cover)[0]) for w in THUMB_WIDTHS}):
            thumb = cover.with_name(f"thumb-{width}.webp")
            if not thumb.exists() or thumb.stat().st_mtime < cover.stat().st_mtime:
                cwebp(cover, thumb, "-q", "80", "-resize", str(width), "0")
            shot["thumbs"].append({"src": str(thumb.relative_to(PUBLIC)), "width": width})
        for block in images:
            block["width"], block["height"] = size(PUBLIC / block["src"])
    SHOTS.write_text(json.dumps(shots, indent=2, ensure_ascii=False) + "\n")

main()
