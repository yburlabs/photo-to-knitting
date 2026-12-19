# photo-to-knitting

Personal tool, no commerce. Keep it small: no accounts, no database, no build step.

- The interface is in Russian, short and plain. README and code comments follow the files they are in.
- `web/pattern.js` is the only place where stitches are counted. It runs in the browser and in Node.
- Every row stores what is done in it. `check()` recounts each row and seam from those actions. When you add a cut, add its seam rules to `check()` and its name to the loop in `tests/pattern.test.js`.
- A better overlap with the outline does not mean better sizes: the fit can hide sleeves under the body. Look at the overlay on real photos before you trust the number.
- No language model in the calculation.

Work is done when these pass:

    node tests/pattern.test.js
    node tests/color.test.js
    uv run --no-project --with pytest --with numpy --with opencv-python-headless --with cma pytest tests
    uvx ruff check .
