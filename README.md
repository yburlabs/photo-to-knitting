# photo-to-knitting

Photo of a sweater in, flat knitting pattern with rows out. Everything runs on your own computer, photos are not uploaded anywhere. The interface is in Russian.

![The page: a cardigan photo with the pattern drawn over it, sizes and cut on the right](docs/page.jpg)

## Run

You need [uv](https://docs.astral.sh/uv/) (`brew install uv` on a Mac).

```
git clone https://github.com/yburlabs/photo-to-knitting
cd photo-to-knitting
uv run server.py
```

The first start downloads the libraries and two models (about 630 MB). Then open http://localhost:8765.

To use it from a phone on the same Wi-Fi, run `uv run server.py --lan` and open the printed address. Anyone on that network can then open the page.

## Use

1. Lay the garment flat, sleeves away from the body, and take the photo from above with the whole garment in the frame.
2. Tap the garment. Add or remove pieces with more taps if the outline is wrong.
3. Type one real measurement in centimetres and the gauge of your swatch.
4. Choose the cut: straight or raglan sleeve, solid front or cardigan, round or V neck. The outline cannot show these. For a deep neckline, tap its lowest point.
5. Compare the blue dashed pattern with the photo, correct the sizes, and knit row by row. Progress is kept in the browser.

Knitting needles and single crochet are supported.

## How it works

| Step | File | What does it |
|---|---|---|
| Cut the garment out | `server.py` | SAM (ViT-B), one tap |
| Find 33 points | `server.py` | HRNet from [GarmentIQ](https://github.com/lygitdata/GarmentIQ) |
| Measure | `fit.py`, `shape.py` | CMA-ES moves the sizes of a flat sweater until it matches the outline |
| Count stitches and rows | `web/pattern.js` | Plain arithmetic, then an independent recount of every row and seam |
| Show the pattern | `web/app.js` | Pieces, chart, rows, and the pattern drawn back over the photo |

No language model is involved.

## How well it works

- Drawn sweaters with known sizes: median error 0.5% for length, 1.2% for chest, 0.8% for sleeve (`tests/test_fit.py`, 16 sweaters).
- 23 real garments, front and back views: the shape is right on all 23 fronts and 20 of 23 backs. It fails when sleeves are pressed against the body or the frame cuts the garment.
- The same garment measured from the front and from the back differs by 2% in length, 4% in sleeve, 6% in chest, 10% in armhole and 20% in cuff. Check armhole and cuff with a tape.
- 90 of 96 test taps on 8 garments found the whole garment with the first tap. When a tap catches only a small part, the program retries with nearby points of the same colour.
- Stitch counts: 80,000 random size sets over 8 cuts. Every pattern it produced adds up; sizes that cannot be knitted are refused with a reason.

Nobody has knitted from these patterns yet. Start with a swatch.

## Not supported

Photos of a garment on a person, reading stitches from the photo, short sleeves, round yokes, set-in sleeves with a cap, balloon sleeves, cables and colour work.

## Test

```
node tests/pattern.test.js
uv run --no-project --with pytest --with numpy --with opencv-python-headless --with cma pytest tests
uvx ruff check .
```

## Credits

Garments in the screenshot and in the tests above come from the [Clothing Dataset for Second-Hand Fashion](https://zenodo.org/records/13788681), CC BY 4.0.

MIT © Ybur AI Labs
