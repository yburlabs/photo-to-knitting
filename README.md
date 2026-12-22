# photo-to-knitting

Found a sweater on the internet and want one like it? Photo in, flat knitting pattern with rows out. You do not need the garment: the photo gives the shape and the picture, you choose the size of the person. Everything runs on your own computer. Photos leave it only if you add keys for paid models. The interface is in Russian.

![The page: a striped sweater with the pattern drawn over it, sizes, cut and colours on the right](docs/page.jpg)

![The front as a colour chart taken from the photo, with the rows next to it](docs/chart.jpg)

## Close, tilted or cropped photos

When the garment is knitted in stockinette and the stitches are visible, the program reads them from the photo (`stitches.py`). It finds the lattice of stitches and rows in the local spectrum, counts along it by phase, and unrolls the garment so that every stitch has the same width. No ruler is needed: the picture is transferred stitch for stitch, and a larger size only gets more plain stitches around it. The cropped half is taken from the other side by symmetry, and the points can be dragged.

- On drawn fabric of 70 × 96 stitches, turned by up to 18° and tilted by up to 30°, the count is within one stitch.
- On the one real close-up tried, the straight lines of the garment stay within 3 rows of 118, and two independent readings of the half width give 38.6 and 39.6 stitches.
- Sleeves outside the frame cannot be measured. Their length is taken from the arm length of the chosen size.
- Embroidered lettering is read stitch by stitch: cells are V-shaped like the stitches, the edge of a thread is where its colour is halfway to the yarn around it, and the grid may drift along the row. On drawn fabric with waves, shade and seven letters, all 3,600 stitches are right (`tests/color.test.js`). Single stitches can be fixed with the pencil on the chart.
- Photos where the stitches are too small are refused, not guessed.

## On a figure

Below the chart the pieces are sewn and put on a body in the browser; drag to turn. The body follows five measurements
(height, chest, waist, hips, neck to wrist), all within 6 mm. The cloth keeps the lengths of the pattern: the median stretch is 1-2%, more in a round yoke.
It shows size, proportions and where the motif lands. It is not a proof of fit: real stretch depends on the yarn, ribbing at the hem and cuffs does not pull in (the collar does, by 14%, as on the pink sweater),
sleeves do not touch the body, and the short rows of a yoke are left out. A yoke with a V-neck is not shown.
On the ready-chart page a file saved by the program is shown as is; any other chart is laid on a plain sweater to try the motif, not to knit from.

## Ready charts

`chart.html` goes the other way: it opens a ready chart and draws the knitted fabric.

| File | What is read |
|---|---|
| PNG, JPG, scan, PDF | the grid is found by itself or inside a frame you draw; colours; symbols are sorted by shape and you say what each one means |
| Knotty XML | stitches, colours, gauge |
| Knitspeak text | stitches row by row; repeats are stretched to a width where all rows add up |
| DesignaKnit .stp, .pat and .cut | colours (stitch types are not documented openly) |
| knitout .k | the fabric the machine would knit, simplified for tubes and partial rows |
| knittingpattern JSON | stitches and colours |
| our .json | everything, saved with «Сохранить схему в файл» |

It saves the fabric as PNG, the chart as PNG (one pixel per stitch), Knotty XML and our .json. Stitchmastery .knt2 is closed: export a PNG from it. KnitML is not read: no files or live programs were found.

Checked on public samples: knitout-examples, Knotty, knittingpattern, AYAB test files (the .stp also against DAKimport), DROPS charts with symbols, and one chart drawn eight ways (with a grid, labels, as a compressed JPG, scaled): at most 2 wrong cells of 5400, 3 with dots over the colours. Two different symbols that look alike in a small picture can be split or mixed, so check the legend.

## Run

You need [uv](https://docs.astral.sh/uv/) (`brew install uv` on a Mac).

```
git clone https://github.com/yburlabs/photo-to-knitting
cd photo-to-knitting
uv run server.py
```

The first start downloads the libraries and two models (about 630 MB). Then open http://localhost:8765. Reading a photo takes almost 6 GB of memory for a moment, about 2.5 GB after that.

To use it from a phone on the same Wi-Fi, run `uv run server.py --lan` and open the printed address. Anyone on that network can then open the page.

## Use

1. Open a photo. Best is a garment lying flat, seen from the front, with the sleeves away from the body.
2. The program outlines the garment by itself. If it picked something else, draw a frame around the garment. Taps add or remove pieces.
3. Choose who it is for: women XS to 5XL, men S to 5XL, children 2 to 16 years, or your own chest and wrist-to-wrist sizes. The fit is read from the photo and can be changed. The page suggests a gauge; knit a swatch and type yours.
4. Choose the cut. The outline cannot show it:
   - sleeve: straight, raglan, round yoke, set-in, or none. Balloon sleeves are found from the outline;
   - front: solid or cardigan;
   - neck: round or V. For a deep neckline, tap its lowest point.
5. Choose the colours: one colour, stripes, or a stitch-by-stitch picture from the photo, up to 16 colours.
6. Compare the blue dashed pattern with the photo, compare the sizes with a garment that fits the person well, and knit row by row. Progress is kept in the browser.

If you do have the garment, open «Вещь у меня, могу измерить»: put an A4 sheet next to it and tap the sheet on the photo, or type one real measurement.

Knitting needles and single crochet are supported.

## Paid models (optional)

Copy `keys.env.example` to `keys.env` and fill in any of the keys. Without keys nothing is sent anywhere. Check them with `uv run boost.py` (costs less than a cent).

| Helper | When it is asked | Services, in order |
|---|---|---|
| Style: sleeve, neck, front, cables | every photo | Gemini Flash, Claude Fable, GPT-6.3 and Gemini 4 through fal, Qwen through DeepInfra; an answer is used when more than half of those who replied give it |
| Outline | the pattern does not fit the outline, or the garment is cut off | SAM 3 through fal; taken only if the pattern fits it better |
| Lay the garment flat | it is worn, folded, or the fit is poor | Nano Banana through fal, then Seedream through DeepInfra |

- Each helper has its own toggle on the page. All are on.
- Three failures in a row switch a helper off for 10 minutes, then one trial request decides. A wrong key or an empty account switches it off at once.
- Spending is counted and shown on the page. The program sets no cap: it spends while the balance on each service lasts.
- The garment is laid flat three times. If length or sleeve differ by more than 12% between the pictures, none is used.
- A garment worn by a person: length is taken from the body, not from the laid-flat picture. ViTPose finds shoulders, elbows, wrists and hips; the hem's place is measured in arm lengths and moved to the arm of the person you knit for (`person.py`, `Body.onBody`). Free, on the laptop; it works without any paid model.
- Checked on sweaters with known sizes put on mannequins by cloth physics (`sim/`): laid flat by Nano Banana it came out 9-30% too long. From the body, on 27 photos (7 bodies from slim to heavy, arms at 40° and out to the sides, sweaters 46-72 cm, camera turned, raised, wide and long lenses) the length is off by a median 1.7%, at worst 7.4%; for a photo left out of the fit, a median 2.1%, at worst 8.8%. Heavier bodies come out a little short.
- Width on a person is taken from the front width of the torso without sleeves (`Body.onBodyWidth`). The front view says little about ease: on the same 27 photos the width is off by a median 3.7%, at worst 7.2%, where the outline with the arms came out 12% too narrow.
- The armhole of a drop-shoulder sleeve on a person is taken from the sleeve's width across the upper arm: on 33 mannequin photos with armholes of 17-24 cm, a median 2% off, at worst 11%. The neck and the cuff could not be read this way: seen from the front they hardly depend on the real ones. For a drop shoulder they come from the proportions of the published DROPS patterns instead: cuff 0.57 of the armhole depth (0.56-0.61 there), neck 1.25 (1.08-1.42, it depends on the design). On the pink sweater this gave neck 26 cm against 28 and cuff 12 against 10.5. A picture read from a garment on a person is marked as unreliable.
- Checked on real photos too: two DROPS 200-13 photos (pattern 8952, size S: length 50 cm, half chest 50.6, armhole 18). With one arm leaning on a wall: length 50, chest 51, armhole 20. With the arm bent in front and the body half turned: length 56.5 (+13%), chest 53. What the real photos changed: a bent arm is shorter on the photo, so the straight one is the measure; a sleeve hanging in front of the hem is not the hem (the first column run down from the neck is; holes from the picture are filled first); a sleeve wider than 0.4 of the arm at the shoulder is a balloon, so the armhole comes from the wearer's size. A pose unlike the mannequins' (one arm bent, or shoulders narrower than 0.55 of the arm) gets a warning that the length may be 15% off.
- Then on 12 DROPS photos of 6 jumpers (drop shoulder, set-in, raglan; sizes S from the patterns). Where the hem is seen and the arms are down, the length is a median 7% off, at worst 13% (6 photos). The width is within 5% on most photos; with arms folded in front or a long tunic it was 12-15% wider. New rules from these photos: both arms bent (the trunk is longer than 1.25 arms) take the trunk as the measure; a hem that stops at a logo frame or the edge of the photo is not measured, and neither is a garment with the elbows above the shoulders (it rides up). The page then says the length comes from the outline and asks to check it.
- The neck on a person cannot be read from the photo either: its visible width did not follow the real one on 21 mannequin photos and 9 real ones (the pose, the collar and the back of the neckline get in the way). The neck depends on the design, so the helpers pick its kind from a fixed list (narrow, regular, wide) and the width is that share of the wearer's back: 0.46, 0.53 and 0.68, from DROPS patterns 9545, 8952, 10086 and 9560 (within 13% for sizes S-XXXL). On the pink sweater worn by the mannequin four models of five said wide: 27 cm on M against 28. Without helpers it is regular.
- The sleeve style is not guessed without the helpers. Tried on 288 DROPS photos of 144 jumpers (raglan, round yoke, set-in): FashionCLIP and DINOv2 features with a linear fit, a crop around the shoulders, oriented edges, small local vision models (SmolVLM 500M, Qwen2-VL 2B). The best got 59% against 42% for always saying raglan; the small models gave one answer for everything. So when the helpers did not answer, the page marks «Рукав» and asks to pick it by the seam on the photo.
- Where the sleeve ends on a person: walking down the arm line (shoulder, elbow, wrist and on) until skin or background shows. Long sleeves on the mannequins and DROPS read 0.96-1.18 of the arm, short ones 0.5-0.67, three-quarter ones about 0.83 (checked on 144 DROPS photos). Below 0.8 the sleeve ends at the same share of the wearer's arm, with a cuff for the upper arm; otherwise at the wrist, as before. Before this a short sleeve on a person came out long.
- Raised arms stretch the garment sideways: on three DROPS photos the width came out 21-22% too wide, so such photos give no width either. Tried and dropped: a fixed correction for the length on real photos (+5% on average) — fitted on the other garments it did not help the held-out one, the errors go both ways.
- Fluffy yarn does not widen the outline: on 74 DROPS raglans and yokes (width of size S from the pattern) the width came out +6.5% for mohair, brushed alpaca and Air and +11.6% for smooth yarns (p = 0.07, the other way round). So no correction. Over all 74 photos the width is +9% against size S, the length +5%: both fit models wearing M rather than S, which the photos do not say.
- Length on real photos, checked on the first photo of 26 DROPS raglans and yokes against size M (DROPS answers in the comments that their models usually wear S or M; for pattern 10438 they name M). The arm alone was a poor yardstick: bent arms look short, and the error was 12.8% in the middle. Now the yardstick is the arm or the trunk (shoulders to hips), whichever is longer; the top is not taken above the shoulders by more than 0.146 of it (a high collar is not the top); a seated person (knees near the hips) is not measured. Recalibrated on the mannequins: 9% in the middle on real photos, 2.8% on the mannequins (was 1.7%).
- Two yarns meeting inside a picture: a border cell shows both, and its average looks like a third yarn. Such cells go to one of the two by the single photo points in them, and a colour that only lives on such borders is dropped. Two equal letters that differ by a stitch or two are completed from each other. After unfolding by stitches the picture is on from the start.
- Several photos of one garment: «Ещё фото этой вещи» measures each photo on the body and takes the middle; from three photos on, one more than 8% off the middle is left out, and photos with a hidden hem or raised arms are not measured. On Benedicte two photos gave 53.5 cm against 50 (single photos 50 and 56.5); on a raglan with four photos 58 against 55.
- On a photo of a person the outline is now cut by the body: positive taps on the chest, belly and upper arms, negative on the face, knees and feet. Without them SAM took the whole mannequin on 7 of 27 photos.
- Agreement is not accuracy. On 10 garments from VITON-HD, photographed on a model and on their own, the three pictures differed by 1 to 6% from each other (checked on 7), but body length against arm span was off by a median of 10%, always towards a usual sweater: a cropped top came out 32% too long. Check the length.
- Style questions on 20 of those photos: both models agreed on "worn" and on the neck 20 times, on the sleeve 17 times.
- On the pink sweater close-up Gemini Flash said drop shoulder and Qwen said raglan; Claude Fable, GPT-6.3 and Gemini 4 all said drop shoulder, which is right.

## How it works

| Step | File | What does it |
|---|---|---|
| Cut the garment out | `server.py` | GrabCut finds a rough frame, SAM (ViT-B) is asked in several ways, the most garment-like answer wins |
| Find the key points | `server.py` | HRNet from [GarmentIQ](https://github.com/lygitdata/GarmentIQ), read both as a long and as a short sleeve |
| Read the scale | `sheet.py` | Edges of the A4 sheet, camera pose, a top-down view of the photo |
| Measure | `fit.py`, `shape.py` | CMA-ES moves the sizes of a flat sweater until it matches the outline |
| Size for the person | `web/body.js` | Body tables plus the fit read from the photo: a long sleeve ends at the wrist, which tells how wide the garment is |
| Take the colours | `shape.py`, `web/color.js` | The photo is flattened onto the pieces, colours are grouped, crooked stripes are straightened |
| Count stitches and rows | `web/pattern.js` | Plain arithmetic, then an independent recount of every row and seam |
| Show the pattern | `web/app.js` | Pieces, chart, rows, and the pattern drawn back over the photo |

No language model counts stitches or sizes.

## How well it works

- Outline without any help: right on 41 of 42 photos. With a frame drawn by hand: 54 of 54 tries on 18 garments, frames up to a quarter too loose.
- A4 sheet: on 23 real photos with a sheet drawn in and a floor grid as the truth, the median error is 1.8% for length and 0.7% for width, the worst 5%. The camera focal length was unknown there; photos that record it should do better.
- Drawn sweaters with known sizes: median error 0.3% for length, 1.7% for chest, 0.8% for sleeve (`tests/test_fit.py`, 16 sweaters).
- 23 real sweaters, front and back views: the shape is right on all 23 fronts and 21 of 23 backs. It fails when sleeves are pressed against the body or the frame cuts the garment.
- The same garment measured from the front and from the back differs by 2% in length, 3% in sleeve, 6% in chest, 9% in armhole, 11% in cuff. Check armhole and cuff with a tape. A hidden armhole is pulled towards a usual depth, so an unusually shallow one comes out about 7% off.
- Published patterns: for the sizes and gauge of five DROPS Design patterns (30 sizes) our stitch counts differ by at most 3 in body and sleeve widths, 8 in the 400-stitch yoke round, and the height of the sleeve cap by at most 2.5 cm (`tests/published.test.js`).
- Virtual knitter: up to 16,000 random size sets knitted from the row words alone. Every piece matches its chart and the requested sizes within one stitch or row (`tests/knitter.test.js`).
- Virtual sewing: pieces are sewn with springs and laid flat (`tests/test_sew.py`). On 23 real garments the straight sleeve comes out within 1.5 cm of the requested sizes, raglan and set-in sleeves lie a median 0.8 and 1.2 cm short, 7 cm at worst on a very long narrow sleeve. Both edges of every seam are compared in length. The model knows nothing of yarn, so it only tests the geometry.
- Sizes for a person: 5,609 of 5,625 combinations of size, fit and cut give a pattern that adds up, the rest are refused with a reason (`tests/body.test.js`). The length is an estimate: the program assumes the garment in the photo is a middle size.
- The page calls a pattern a draft until the sizes are compared with a garment that fits and a swatch is made.
- Stitch counts: 200,000 random size sets over 20 cuts. Every pattern it produced adds up; sizes that cannot be knitted are refused with a reason.

Nobody has knitted from these patterns yet. Start with a swatch.

## Not supported

Photos of a garment on a person without paid models, reading small stitches, cables and lace. Short rows in the round yoke raise the back by 4 cm at most; a deeper round neck needs another cut. The back of a picture garment is plain: one photo does not show it.

## Test

```
node tests/pattern.test.js
node tests/knitter.test.js
node tests/published.test.js
node tests/body.test.js
node tests/color.test.js
uv run --no-project --with pytest --with numpy --with opencv-python-headless --with cma --with scipy --with pillow pytest tests
uvx ruff check .
```

## Credits

Body sizes follow the Craft Yarn Council tables ([women](https://www.craftyarncouncil.com/standards/woman-size), [men](https://www.craftyarncouncil.com/standards/man-size), children).

Garments in the screenshot and in the tests above come from the [Clothing Dataset for Second-Hand Fashion](https://zenodo.org/records/13788681), CC BY 4.0.

## License

[PolyForm Noncommercial 1.0.0](LICENSE) © Ybur AI Labs: free for personal use, study, research and non-profit work; no commercial use.
Versions published before 21 December 2026 were under MIT.
