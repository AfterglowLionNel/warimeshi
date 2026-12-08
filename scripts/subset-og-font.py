"""python scripts/subset-og-font.py <upstream ZenKakuGothicNew-Regular.ttf>

Requires fonttools. The output is a renamed subset under the original OFL.
Only used when editing OG copy; it is not required at request/build time.
"""
from pathlib import Path
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
font = TTFont(sys.argv[1])
job = subset.Subsetter()
job.populate(text=(root / "app/opengraph-image.tsx").read_text(encoding="utf-8"))
job.subset(font)
for record in font["name"].names:
    if record.nameID in (1, 4, 6, 16):
        record.string = ("WarimeshiOG-Regular" if record.nameID == 6 else "WarimeshiOG").encode(record.getEncoding())
font.save(root / "assets/fonts/WarimeshiOG.ttf")
print("Wrote assets/fonts/WarimeshiOG.ttf")
