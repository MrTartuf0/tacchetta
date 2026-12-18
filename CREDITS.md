# Credits and third-party licences

## Fonts (`docs/fonts.js`)

Glyph outlines and kerning for a subset of Latin characters, converted with `tools/makefonts.mjs` from
**Liberation Serif** and **Liberation Sans** 2.1.5:

- Digitized data copyright (c) 2010 Google Corporation, with Reserved Font Arimo, Tinos and Cousine.
- Copyright (c) 2012 Red Hat, Inc., with Reserved Font Name Liberation.

Licensed under the SIL Open Font License, Version 1.1 (full text in `docs/fonts.js` and `tools/OFL-1.1.txt`).
The subset is a Modified Version offered as "Serif tipo Times" / "Sans tipo Arial" and does not use the Reserved Font Names.

## Backgrounds (`docs/bg-*.jpg`, `docs/env-*.js`)

Derived with `tools/panorama.py` (tone-mapped background and a small lighting map) from:

- **Climbing Gym** by Dimitrios Savva (photography) and Jarod Guest (processing), Poly Haven, CC0:
  https://polyhaven.com/a/climbing_gym
- **Rock Theatre Viewpoint**, Open HDRI, CC0: https://openhdri.org/h/rock-theatre-viewpoint

## Libraries

- **three.js** r170, MIT licence, https://threejs.org (loaded from jsDelivr by the configurator)
- **opentype.js** 1.3.4, MIT licence, https://opentype.js.org (loaded from jsDelivr when you use your own font)
- **manifold-3d**, Apache 2.0 licence, https://github.com/elalish/manifold (only for the command-line checks)
