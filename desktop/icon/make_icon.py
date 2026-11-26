"""Draws the OpenSignalEdit app icon (app.ico for the exe, favicon.png for the page; copy that to LayoutMaker/public).

Run: python host/icon/make_icon.py   (needs Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).parent
S = 1024  # drawn large, scaled down for every size

BG = (15, 23, 42)  # header colour (slate-900)
TRACK = (226, 232, 240)
SIGNAL_BODY = (30, 41, 59)
GREEN = (34, 197, 94)
RED_OFF = (71, 85, 105)


def draw() -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((32, 32, S - 32, S - 32), radius=200, fill=BG)

    w = 64
    # main track and a diverging switch
    d.line((120, 700, S - 120, 700), fill=TRACK, width=w)
    d.line((330, 700, 560, 470), fill=TRACK, width=w)
    d.line((560, 470, S - 120, 470), fill=TRACK, width=w)
    for x, y in ((120, 700), (S - 120, 700), (S - 120, 470)):
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=TRACK)
    d.ellipse((560 - w / 2, 470 - w / 2, 560 + w / 2, 470 + w / 2), fill=TRACK)
    d.ellipse((330 - w / 2, 700 - w / 2, 330 + w / 2, 700 + w / 2), fill=TRACK)

    # signal: mast and a head with green (on) and red (off) lights
    d.rectangle((228, 300, 260, 640), fill=TRACK)
    d.rounded_rectangle((170, 130, 318, 380), radius=74, fill=SIGNAL_BODY, outline=TRACK, width=22)
    d.ellipse((204, 166, 284, 246), fill=RED_OFF)
    d.ellipse((204, 266, 284, 346), fill=GREEN)
    return img


def main() -> None:
    big = draw()
    sizes = [16, 24, 32, 48, 64, 128, 256]
    big.resize((256, 256), Image.LANCZOS).save(HERE / "app.ico", sizes=[(s, s) for s in sizes])
    big.resize((64, 64), Image.LANCZOS).save(HERE / "favicon.png")


if __name__ == "__main__":
    main()
