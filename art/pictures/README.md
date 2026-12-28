# Three drink photographs and the end of the ring

These scripts made `gin.webp`, `stout.webp` and `white-wine.webp` for the window "Find my pour", and gave the planet above the shop at night the lower edge of its ring. The site itself never runs them.

| File | What it does |
| --- | --- |
| `gin.py` | whiskey and orange peel of `spirits.webp` become gin and tonic with a twist of lemon |
| `stout.py` | the golden beer of `craft-beer.webp` becomes an oatmeal stout |
| `white_wine.py`, `bowl.py` | the red wine of `wine.webp` becomes a Sauvignon Blanc. `bowl.py` follows light rays through the glass, because red wine hides what a clear one shows |
| `finale.py`, `planet.py` | the ring in `finale-wide.webp` and `finale-tall.webp` ends above the roof and is no longer cut off by it, and the planet lights the roof, the wall and the wet ground. Also makes `finale-lights.webp` |
| `retouch.py` | what they share: light, masks, saving |

Each drink is taken apart into the light that the glass throws back, which is white, and the light that comes through the drink. The first stays as it was photographed. The second gets the colour of the new drink. The masks are drawn by hand along the edges, so a new or re-cropped photograph needs new ones.

```sh
cd art/pictures                 # Python 3.13 with numpy, scipy, pillow and numba
python gin.py [FOLDER]          # without a folder the picture goes to dist/assets
python stout.py [FOLDER]
python white_wine.py [FOLDER]
python finale.py BEFORE [FOLDER]
```

`BEFORE` is a folder with the two pictures of the shop as they were before this step, `finale-wide.png` and `finale-tall.png`, and the `finale-lights.webp` of that time. The `.webp` files of commit efa2450 work too, with a little more loss. Never run it on its own result: the ring would be lifted twice.

What must change together: `finale.py` holds where the roof, the planet and its ring lie, the same numbers as in `FRAMES` in `dist/finale-lights.js`, and the amber light of the planet, whose colours and strength are in that file again. Bright things have to stay above the roof, because the canvas darkens everything below it while the lights are off.
