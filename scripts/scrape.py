"""Scrape Dribbble shots into src/shots.json and public/media/<id>/, then optimize them.

Usage: python3 -I scripts/scrape.py   (run from the project root)

Which shots: the first `pages` profile pages, minus `exclude`, plus `include`
(older shots, found by paging further). See scripts/selection.json.
Shot pages block curl, so they are loaded in headless Brave and cached in .cache/.
"""
import html, json, re, subprocess, pathlib, time, sys

ROOT = pathlib.Path.cwd()
PUBLIC = ROOT / "public"
CACHE = ROOT / ".cache"
PROFILE = "https://dribbble.com/AndrejDesignSats/shots?page={}&per_page=24"
BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
# Old sign-offs that don't belong on the portfolio.
BOILERPLATE = re.compile(r"like what you see|like my fb page|follow me on|^-$", re.I)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

def curl(url):
    return subprocess.run(["curl", "-sfL", "-A", UA, "-H", "X-Requested-With: XMLHttpRequest", url],
                          check=True, capture_output=True).stdout

def download(url, dest):
    if dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(curl(url))
    time.sleep(0.2)

def listing(page):
    doc = curl(PROFILE.format(page)).decode()
    for block in re.split(r'<li\s+id="screenshot-', doc)[1:]:
        sid = re.match(r"(\d+)", block).group(1)
        href = re.search(r'href="(/shots/' + sid + r'[^"]*)"', block).group(1)
        title = html.unescape(re.search(r'class="shot-title">\s*(.*?)\s*</div>', block, re.S).group(1)).strip()
        alt = html.unescape(re.search(r'<img src="[^"]+" alt="([^"]*)"', block).group(1))
        cover = re.search(r'<img src="(https://cdn\.dribbble\.com/[^"?]+)', block).group(1)
        yield {"id": sid, "slug": href.split("/")[-1], "title": title,
               "tags": alt[len(title):].strip() if alt.startswith(title) else "",
               "url": "https://dribbble.com" + href, "cover_src": cover}

def shot_page(shot):
    path = CACHE / f"{shot['id']}.html"
    if not path.exists() or path.stat().st_size < 10000:
        CACHE.mkdir(exist_ok=True)
        out = subprocess.run(["perl", "-e", "alarm 60; exec @ARGV", BRAVE, "--headless", "--no-first-run",
                              "--disable-extensions", f"--user-data-dir={CACHE / 'brave-profile'}",
                              "--virtual-time-budget=12000", "--dump-dom", shot["url"]],
                             capture_output=True).stdout
        path.write_bytes(out)
    return path.read_text(errors="replace")

def media_url(src):
    return html.unescape(src).split("?")[0]

def blocks(doc):
    """Ordered content of a shot: images, videos and text paragraphs."""
    if '<div id="ssr-app">' not in doc:
        # Older shots: a single media element, full file in data-animated-url.
        if "js-media-shot" not in doc:
            return []
        seg = doc[doc.index("js-media-shot"):]
        src = re.search(r'data-animated-url="(https://cdn\.dribbble\.com/[^"]+)"', seg[:5000])
        return [{"type": "image", "src": media_url(src.group(1))}] if src else []
    seg = doc[doc.index('<div id="ssr-app">'):]
    seg = seg[:seg.index("shot-description-container")] if "shot-description-container" in seg else seg
    seg = re.sub(r"<style.*?</style>|<script.*?</script>", "", seg, flags=re.S)
    out, seen = [], set()
    for part in re.split(r'data-test="content-block-\d+"', seg)[1:]:
        # The split lands inside a tag; drop its tail, and any tag cut off at the end.
        part = re.sub(r"<[^>]*$", "", part[part.find(">") + 1:])
        videos = re.findall(r'<(?:video|source)\b[^>]*\bsrc="(https://cdn\.dribbble\.com/[^"]+\.mp4[^"]*)"', part)
        images = re.findall(r'<img\b[^>]*?(?:data-src|src)="(https://cdn\.dribbble\.com/userupload/[^"]+)"', part)
        if videos:
            url = media_url(videos[0])
            if url not in seen:
                seen.add(url); out.append({"type": "video", "src": url})
        elif images:
            for src in images:
                url = media_url(src)
                if url not in seen:
                    seen.add(url); out.append({"type": "image", "src": url})
        else:
            paras = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", p))).strip()
                     for p in re.split(r"</p>|<br\s*/?>", part)]
            paras = [p.lstrip("- ") for p in paras if p and not BOILERPLATE.search(p)]
            paras = [p for p in paras if p]
            if paras:
                out.append({"type": "text", "paragraphs": paras})
    return out

def save_media(sid, n, block):
    src = block.pop("src")
    ext = src.rsplit(".", 1)[-1].lower()
    if block["type"] == "video":
        name, url = f"{n}.mp4", src
    elif ext == "gif":
        name, url = f"{n}.gif", src
    else:
        name, url = f"{n}.webp", src + "?format=webp&resize=1800x0"
    download(url, PUBLIC / "media" / sid / name)
    block["src"] = f"media/{sid}/{name}"
    return block

def main():
    sel = json.loads((ROOT / "scripts" / "selection.json").read_text())
    include = {str(i) for i in sel["include"]}
    exclude = {str(i) for i in sel["exclude"]}
    chosen, page = [], 1
    while True:
        found = list(listing(page))
        if not found:
            break
        for s in found:
            if (page <= sel["pages"] and s["id"] not in exclude) or s["id"] in include:
                chosen.append(s)
        have = {s["id"] for s in chosen}
        print(f"page {page}: {len(chosen)} chosen", file=sys.stderr)
        if page >= sel["pages"] and include <= have:
            break
        page += 1
    missing = include - {s["id"] for s in chosen}
    if missing:
        print(f"not found on profile: {sorted(missing)}", file=sys.stderr)

    shots = []
    for s in chosen:
        download(s["cover_src"] + "?format=webp&resize=1600x0", PUBLIC / "media" / s["id"] / "cover.webp")
        content = [save_media(s["id"], n, b) if b["type"] != "text" else b
                   for n, b in enumerate(blocks(shot_page(s)), 1)]
        print(f"  {s['id']} {s['title'][:40]}: {len(content)} blocks", file=sys.stderr)
        posted = re.search(r'"postedOn":"([^"]+)"', shot_page(s))
        shots.append({k: v for k, v in s.items() if k != "cover_src"} |
                     {"cover": f"media/{s['id']}/cover.webp", "blocks": content,
                      "posted": posted.group(1) if posted else ""})
    (ROOT / "src" / "shots.json").write_text(json.dumps(shots, indent=2, ensure_ascii=False))
    subprocess.run([sys.executable, "-I", ROOT / "scripts" / "optimize.py"], check=True)

main()
