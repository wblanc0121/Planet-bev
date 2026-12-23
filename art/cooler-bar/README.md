# The bar of the cooler picks, as a 3D scene

These scripts made every picture `dist/assets/cooler-*.webp` and the line `const BAR = ...` in `dist/cooler-bar.js`. The site itself never runs them.

| File | What it holds |
| --- | --- |
| `bar_set.py` | the room: oak bar, brass rails, ring, lamps, coolers, light |
| `bar_glass.py` | the first drink: glass, ice, foam, drops |
| `bar_can.py`, `label.py` | the second drink: the can, and its print drawn from the shop's own photo |
| `shots.py` | which pictures are taken, from where and how large |
| `render.py`, `barlib.py` | Blender takes them |
| `develop.py`, `export.py` | clean the noise, give them the look of the site, cut the drinks out |
| `wire.py` | puts the pictures and their numbers into `dist/` |

## Make the pictures

Python 3.13 with these packages: `bpy` 5.3 (Blender as a module), `numpy`, `scipy`, `scikit-image`, `pillow`, `OpenEXR`, `resvg_py`.

```sh
cd art/cooler-bar
python label.py                                                      # can-label.png
python shots.py draft                                                # or: final
python render.py --drink none  --shots plate.json --out renders      # the empty bar
python render.py --drink none  --shots empty.json --out renders      # the empty bar in the focus of each frame
python render.py --drink glass --shots glass.json --out renders
python render.py --drink can   --shots can.json   --out renders
python export.py renders export
python wire.py export
```

Try everything with `draft` first. `final` needs about two hours on four cores. Only the drink that changed has to be rendered again: `python export.py renders export can`.

## Put another drink on the bar

- **Another can of the same size:** only `label.py`. Draw it from the shop's own photo.
- **Another iced drink:** colors, ice and foam are in `bar_glass.py`.
- **Another shape:** write it like `bar_can.py`, with `make()` returning its parts and the foot at 0, 0, 0. It has to stay inside the boxes `BODY`, `FLOOR` and `RUN` in `shots.py`. The liquid that swings and the ice in the shader of `dist/cooler-bar.js` belong to the first drink only.
- Then change name, date, sentence, photo and links of the pick in `dist/index.html`.

Only real picks that the shop has posted, with their real dates. No invented drinks, prices or stock.
