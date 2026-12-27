"""python scripts/line-richmenu-image.py <ZenKakuGothicNew-Bold.ttf>

LINE の下部メニュー（リッチメニュー）の画像 assets/line/richmenu.png を作る。
文字はサイトと同じ Zen Kaku Gothic New（SIL OFL 1.1）。ボタンの並びは lib/line/richmenu.ts の RICH_MENU_AREAS と同じ。
"""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
W, H = 2500, 843
# 上の段に4つ、下の段に3つ。並びは scripts/line-richmenu.mjs と同じ。
ROWS_LABELS = [["注文する", "画像から追加", "注文履歴", "精算"], ["招待する", "テーブル変更", "その他"]]
BG, LINE, INK, PRIMARY, ON_PRIMARY = "#FAFAF7", "#E7E5DF", "#1A1A1A", "#B74630", "#FFFFFF"

img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)
ch = H / len(ROWS_LABELS)
for r, labels in enumerate(ROWS_LABELS):
    cw = W / len(labels)
    y0, y1 = round(r * ch), round((r + 1) * ch)
    for c, label in enumerate(labels):
        x0, x1 = round(c * cw), round((c + 1) * cw)
        primary = r == 0 and c == 0
        if primary:
            d.rectangle([x0, y0, x1, y1], fill=PRIMARY)
        # 枠の幅の8割に収まらない長い文字は、収まるまで小さくする。
        size = 84
        f = ImageFont.truetype(sys.argv[1], size)
        while d.textlength(label, font=f) > (x1 - x0) * 0.8 and size > 44:
            size -= 4
            f = ImageFont.truetype(sys.argv[1], size)
        d.text(((x0 + x1) / 2, (y0 + y1) / 2), label, font=f, fill=ON_PRIMARY if primary else INK, anchor="mm")
        if c > 0:
            d.line([x0, y0, x0, y1], fill=LINE, width=4)
d.line([0, round(ch), W, round(ch)], fill=LINE, width=4)

out = root / "assets/line/richmenu.png"
out.parent.mkdir(parents=True, exist_ok=True)
img.save(out, optimize=True)
print(out, out.stat().st_size, "bytes")
