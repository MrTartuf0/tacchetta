<p align="center"><img src="docs/logo-vitrocks.svg" alt="vit rocks" height="64"></p>

<h1 align="center">tacchetta</h1>

<p align="center"><b>A parametric, 3D-printable warm-up hangboard with a live web configurator.</b><br>
Two edge depths in one pocket, a rim that rises smoothly around the perimeter, holes for a 6&nbsp;mm cord,<br>engraved text and rock-like grip textures.</p>

<p align="center"><a href="https://mrtartuf0.github.io/tacchetta/"><b>→ Open the configurator</b></a> · <a href="#in-italiano">Italiano</a></p>

![tacchetta with engraved text on sandstone boulders](media/hero-rock.jpg)

## What it is

*Tacchetta* is what Italian climbers call a small edge. This one fits in your pocket: hang it from a cord on a tree, a bolt or a door frame and warm up your fingers before climbing. The two edges share one pocket, the deep one (20&nbsp;mm by default) on one long side and the shallow one (15&nbsp;mm) on the other, with the depth changing smoothly around the perimeter instead of stepping at the corners.

| | |
|---|---|
| ![rock-like grip texture](media/grip-gym.jpg) | ![hanging from its cord](media/hanging-gym.jpg) |

## The configurator

- **Simple mode**: pick hand size, edge depths, grip, text and colour, then download the STL. Made for people who want to give one as a present and don't own a printer.
- **Advanced mode**: every parameter. Edge depths and radii, incut, how the depth rises along the short sides, ergonomic arches, outline, fillets, cord and groove, grip pattern and size, text font, position, size, depth and softness (or your own font), filament colours and finishes, backgrounds (or your own HDRI or a 360° photo of your crag).
- Italian and English, works on phones. Everything runs in your browser: nothing is uploaded anywhere.

![the configurator](media/configurator.jpg)

## Ready-made files

`models/` has the default size (110 × 66 mm) with three pairs of edges, ridge grip and no text, as STL and 3MF:

| file | edges | height |
|---|---|---|
| `tacchetta-25-20` | 25 / 20 mm, easier | 33 mm |
| `tacchetta-20-15` | 20 / 15 mm, classic | 28 mm |
| `tacchetta-15-10` | 15 / 10 mm, harder | 23 mm |

For other sizes, text or grip patterns, use the configurator.

## Printing

- Print it the way it comes out: back on the bed, no supports. The only overhang is the short bridge over the cord groove.
- PETG or PLA+, 100% infill (or at least 6 walls and 40% gyroid), 0.16–0.2 mm layers. About 110 g of filament at the default size.
- The modelled grip replaces fuzzy skin: leave fuzzy skin off so the text stays crisp.
- Engraved text: slow outer walls, and put the seam on the back or in a corner, away from the letters.
- Layers run parallel to the back, so the root of the walls is loaded across layers: print a little hotter, with a moderate fan, for good layer bonding.

## Safety

A 3D print can break without warning. Before hanging your full weight, load it with your feet on the ground and check for cracks. Use it close to the ground, over a crash pad, check it before every session and retire it if it cracks or turns white at the edges. You use it at your own risk: the licences come with no warranty.

## Run it locally

The site is static, `docs/` is all of it (it's also what GitHub Pages serves):

```sh
npx serve docs            # or: python3 -m http.server -d docs
```

three.js and opentype.js are loaded from jsDelivr.

## Command line

```sh
npm install
node tools/build.mjs --edgeDeep 25 --edgeShallow 20 --text "Marta" --font sans-b --out out/marta
node tools/validate.mjs   # every simple-mode combination must be a closed mesh with two through-holes
```

Every parameter in `DEFAULTS` (`docs/hangboard-core.js`) works as `--name value`. You get an STL and a 3MF, checked with manifold-3d.

## How it works

- `docs/hangboard-core.js`: the geometry, plain JavaScript with no dependencies. One cross-section profile is swept around a superellipse outline, and its height follows the edge depth around the perimeter. Cord holes, groove, grip texture and engraved text are built straight into a single watertight mesh, without booleans.
- `docs/text.js` lays text out on the outer band; `docs/fonts.js` holds the built-in fonts as glyph outlines.
- `docs/app.js` is the configurator and its three.js preview; `docs/i18n.js` the strings; `docs/backgrounds.js` the panoramas.
- `tools/`: command-line build and checks, plus the scripts that regenerate the fonts and the backgrounds.

## Licences

- Code: MIT, see [`LICENSE`](LICENSE).
- 3D model (the files in `models/` and the files the configurator exports): CC BY 4.0, see [`LICENSE-MODEL.md`](LICENSE-MODEL.md). Credit: *tacchetta by vit rocks*.
- Third-party files: see [`CREDITS.md`](CREDITS.md). Fonts under the SIL Open Font License, CC0 HDRIs from Poly Haven and Open HDRI, three.js and opentype.js under MIT.
- The vit rocks logo is not covered by these licences.

---

## In italiano

**tacchetta** è una hangboard tascabile da stampare in 3D, parametrica, con un configuratore web. Due tacche nella stessa conca, la profonda (20&nbsp;mm) su un lato lungo e la bassa (15&nbsp;mm) sull'altro, con un bordo che cresce in modo continuo lungo tutto il perimetro. Fori per un cordino da 6&nbsp;mm, testo inciso sulla fascia esterna, grip a righe o "roccia".

**[→ Apri il configuratore](https://mrtartuf0.github.io/tacchetta/)**

- **Modalità semplice**: misura delle mani, tacche, presa, scritta e colore, poi scarichi l'STL. Pensata per chi la vuole regalare e non ha una stampante.
- **Modalità avanzata**: tutti i parametri, i tuoi font e i tuoi sfondi.
- In italiano e in inglese, funziona anche da telefono, tutto resta nel tuo browser.

**Stampa**: retro sul piatto, nessun supporto. PETG o PLA+, riempimento 100% (o almeno 6 perimetri e 40% gyroid), strato 0,16–0,2 mm. Con il grip modellato lascia spento il fuzzy skin.

**Sicurezza**: una stampa 3D può rompersi senza preavviso. Prima di appenderti del tutto, carica a piedi a terra e controlla che non ci siano crepe. Usala vicino a terra, sopra un crash pad, e controllala prima di ogni sessione. L'uso è a tuo rischio.

**Licenze**: codice MIT, modello 3D CC BY 4.0 (citando *tacchetta by vit rocks*), crediti di terze parti in [`CREDITS.md`](CREDITS.md). Il logo vit rocks non è coperto da queste licenze.
