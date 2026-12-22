# photo-to-knitting

Personal tool, no commerce. Keep it small: no accounts, no database, no build step.

- Main use: a photo of someone else's garment from the internet. The garment is not at hand, so never require a measurement of it. The photo gives the style and the picture, the wearer gives the size (`web/body.js`). Measuring a real garment is a side path.
- The interface is in Russian, short and plain. README and code comments follow the files they are in.
- `web/pattern.js` is the only place where stitches are counted. It runs in the browser and in Node.
- Every row stores what is done in it. `check()` recounts each row and seam from those actions. When you add a cut, add its seam rules to `check()` and its name to the loop in `tests/pattern.test.js`.
- `tests/knitter.test.js` knits from the row words alone. New wording needs a new rule there; never let it read the numbers behind the words.
- `tests/published.test.js` compares stitch counts with published patterns that people have knitted. Only numbers are taken from them.
- A better overlap with the outline does not mean better sizes: the fit can hide sleeves under the body. Look at the overlay on real photos before you trust the number.
- `stitches.py` refuses a photo when the lattice is unclear. Keep it that way: a wrong stitch count looks convincing.
- No language model in the calculation. A model may only pick the style from a fixed list of answers (`boost.py`); stitches and sizes are never asked.
- Paid models live in `boost.py` only: each behind a toggle, a circuit breaker and its own key. Spending is counted, not capped. All are on by default. The program must work the same with none of them. Keys stay in `keys.env`, never in git, logs or API answers.
- `web/chart.html` opens ready charts. Every format in `web/formats.js` becomes the same thing: rows of colour numbers and stitch kinds. A file that does not add up is refused, not guessed; what was simplified goes to `notes`.
- `web/wear.js` sews the pieces and drapes them on `web/figure.js` in the browser. Spring lengths come only from stitches and rows of the pattern; never tune them to look better. `web/figure.bin` is made once by `sim/figure.py`. The user's photo and measurements stay in the browser, never in git.
- Colours and stitches are never read from a generated picture as if it were the photo.

Work is done when these pass:

    node tests/pattern.test.js
    node tests/knitter.test.js
    node tests/published.test.js
    node tests/body.test.js
    node tests/color.test.js
    node tests/formats.test.js
    node tests/wear.test.js
    uv run --no-project --with pytest --with numpy --with opencv-python-headless --with cma --with scipy --with pillow pytest tests
    uvx ruff check .
