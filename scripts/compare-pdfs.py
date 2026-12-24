"""Create a local, self-contained visual comparison. Requires PyMuPDF and Pillow."""
import argparse
import base64
import html
import io
from pathlib import Path

import fitz
from PIL import Image, ImageChops, ImageOps


def render(page):
    if page is None:
        return None
    rect = page.rect
    if not (0 < rect.width <= 2400 and 0 < rect.height <= 2400):
        raise ValueError("Unsupported page dimensions")
    pix = page.get_pixmap(colorspace=fitz.csRGB, alpha=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def picture(img, name):
    if img is None:
        return '<p class="missing">No corresponding page</p>'
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    data = base64.b64encode(buf.getvalue()).decode('ascii')
    return f'<a href="data:image/png;base64,{data}" download="{name}.png"><img alt="{name}" loading="lazy" src="data:image/png;base64,{data}"></a>'


def compare(left, right):
    if left is None or right is None:
        return None, 'Page count differs'
    if left.size != right.size:
        return None, 'Page dimensions differ'
    # Count each pixel once if any RGB channel changes by at least 32.
    r, g, b = ImageChops.difference(left, right).split()
    peak = ImageChops.lighter(r, ImageChops.lighter(g, b))
    changed = sum(peak.histogram()[32:])
    rate = changed * 100 / (left.width * left.height)
    heat = ImageOps.colorize(peak.point(lambda x: x if x >= 32 else 0), 'white', '#b3290a')
    return heat, f'{rate:.3f}% of pixels changed'


CSS = """
*{box-sizing:border-box}body{margin:0;background:#eff3f5;color:#162e3d;font:16px/1.5 system-ui}
main{max-width:1670px;margin:auto;padding:2vw}h1{margin:0;font-size:30px}h2{font-size:18px}
h3{font-size:14px;overflow-wrap:anywhere;color:#215b60}section{margin:30px 0;break-inside:avoid}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}img{width:100%;display:block}
article{padding:0 14px 14px;background:white;border:1px solid #c8d3da;border-radius:8px}
summary{cursor:pointer;color:#14515b}p{max-width:86ch}.missing{padding:2em;color:#8b360e}
@media(max-width:800px){.grid{grid-template-columns:1fr}main{padding:18px}}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('before', 'after', 'output'):
        parser.add_argument(key, type=Path)
    args = parser.parse_args()
    if args.output.suffix.lower() != '.html' or args.output.exists():
        parser.error('Choose a new .html output path')
    if any(f.stat().st_size > 100*1024**2 for f in (args.before,args.after)):
        parser.error('Each input must be at most 100 MiB')
    with fitz.open(args.before) as a, fitz.open(args.after) as b:
        if not all(doc.is_pdf and not doc.needs_pass and 0 < len(doc) <= 100 for doc in (a,b)):
            parser.error('Choose unlocked PDFs with 1 to 100 pages')
        labels = (f'Before · {html.escape(args.before.name)}',f'After · {html.escape(args.after.name)}','Differences')
        start = f"""<!doctype html><html lang="en"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>PDF comparison</title><style>{CSS}</style><main><h1>PDF comparison</h1>
<p>Before has {len(a)} pages. After has {len(b)} pages. Pages are paired by position at 72 dpi. Red marks changes of at least 32 levels in any color channel. Differences can reflect font rendering or reflow. Check page breaks, margins and captions manually.</p>
<p>Select an image to save a PNG. This local report embeds the rendered manuscript pages.</p>"""
        sections = []
        size = 0
        for i in range(max(len(a),len(b))):
            x,y = (render(doc[i] if i<len(doc) else None) for doc in (a,b))
            diff, stat = compare(x,y)
            cards = []
            for j, (name, im) in enumerate(zip(labels,(x,y,diff))):
                content = picture(im,f'page-{i+1}-{("before","after","difference")[j]}') if j<2 or im else '<p class="missing">Comparison unavailable</p>'
                cards.append(f'<article><h3>{name}</h3>{content}</article>')
            block = f'<section><h2>Page {i+1} · {stat}</h2><div class="grid">{"".join(cards)}</div></section>'
            size += len(block)
            if size > 180*1024**2:
                parser.error('Comparison exceeds 180 MiB. Compare shorter sections.')
            sections.append(block)
            print(i+1,stat)
        with args.output.open('x',encoding='utf8') as out:
            out.write(start)
            out.writelines(sections)
            out.write('</main></html>\n')


if __name__ == '__main__':
    main()
