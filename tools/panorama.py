# Derive a configurator background from an HDRI (Radiance .hdr or OpenEXR):
#   bg-<id>.jpg  2:1 panorama tone-mapped like three.js ACESFilmic (exposure 1), shown behind the model
#   env-<id>.js  512 x 256 lighting map (RGBE, raw deflate, base64) with the brightest lights taken out and
#                returned as one directional "sun": direction, colour and irradiance, so shadows match the panorama
# usage: python3 tools/panorama.py <file.hdr|file.exr> <id> docs "<credit>"   (needs numpy, opencv-python, OpenEXR for .exr)
# then add { id, jpg: './bg-<id>.jpg', env: './env-<id>.js', rot } to docs/backgrounds.js and its names to docs/i18n.js
import sys, json, zlib, base64, os
import numpy as np, cv2
src, pid, out, credit = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
if src.lower().endswith('.exr'):
    import OpenEXR
    with OpenEXR.File(src) as f:
        ch = f.channels()
        px = ch['RGBA'].pixels if 'RGBA' in ch else (ch['RGB'].pixels if 'RGB' in ch else np.dstack([ch[c].pixels for c in 'RGB']))
    hdr = np.ascontiguousarray(px[..., :3], np.float32)
else:
    hdr = cv2.imread(src, cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32)
hdr = np.nan_to_num(np.maximum(hdr, 0), posinf=65000)
H, W, _ = hdr.shape
if (W, H) != (2048, 1024): hdr = cv2.resize(hdr, (2048, 1024), interpolation=cv2.INTER_AREA); H, W = 1024, 2048
Y = np.array([0.2126, 0.7152, 0.0722], np.float32)
lum = hdr @ Y
# per-pixel solid angle and direction (three.js equirect convention: image top = up, u = atan2(z, x) / 2pi + 0.5)
el = (0.5 - (np.arange(H) + 0.5) / H) * np.pi
az = ((np.arange(W) + 0.5) / W - 0.5) * 2 * np.pi
dw = (2 * np.pi / W) * (np.pi / H) * np.cos(el)[:, None] * np.ones((1, W))
D = np.stack([np.cos(el)[:, None] * np.cos(az)[None], np.sin(el)[:, None] * np.ones((1, W)), np.cos(el)[:, None] * np.sin(az)[None]], -1)
up = el > 0
E_up = float((lum * dw)[up].sum())
# the lights: pixels far brighter than the sky around them
K = 25.0 * float(np.median(lum[up]))
over = np.maximum(lum - K, 0)
removed_w = over * dw                                 # luminance energy taken out of each pixel
Erem = float(removed_w.sum())
frac = Erem / max(1e-9, float((lum * dw).sum()))
spread = 0.0
if Erem > 1e-6:
    d = (D * removed_w[..., None]).sum((0, 1)); d /= np.linalg.norm(d)
    # coherence: how much the removed light hangs together around its mean direction (1 = a single sun).
    # Many lamps (indoors) stay mostly in the map: only the coherent part becomes the directional light.
    spread = float((removed_w * np.clip(D @ d, 0, 1)).sum() / Erem)
    wgt = float(np.clip((spread - 0.6) / 0.4, 0, 1))
    scale = np.where(lum > K, 1 - wgt * (1 - K / np.maximum(lum, 1e-9)), 1.0)[..., None]
    rgb_rem = ((hdr * (1 - scale)) * dw[..., None]).sum((0, 1))
    col = rgb_rem / max(1e-9, float(rgb_rem @ Y))     # unit luminance
    env_src = hdr * scale
    Erem *= wgt
else:
    d = np.array([0.3, 0.9, 0.3]); d /= np.linalg.norm(d); col = np.ones(3); env_src = hdr
print(f'{pid}: lum median(up) {np.median(lum[up]):.3f} max {lum.max():.0f} K {K:.2f} | to the sun {Erem:.2f} of {float((lum*dw).sum()):.2f} (lights {frac:.0%}) '
      f'| sun dir {np.round(d, 3)} elev {np.degrees(np.arcsin(d[1])):.1f} | colour {np.round(col, 3)} | coherence {spread:.2f} | E_up {E_up:.2f}')
# background JPEG: three.js ACESFilmicToneMapping (r170), exposure 1, sRGB
IN = np.array([[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]], np.float32)
OUT = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], np.float32)
v = (hdr / 0.6) @ IN.T
v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
v = np.clip(v @ OUT.T, 0, 1)
srgb = np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(v, 1 / 2.4) - 0.055)
img = (srgb * 255 + 0.5).astype(np.uint8)
cv2.imwrite(f'{out}/bg-{pid}.jpg', img[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
cv2.imwrite(f'{out}/preview-{pid}.jpg', cv2.resize(img, (1600, 800), interpolation=cv2.INTER_AREA)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])
# lighting map
ew, eh = 512, 256
env = cv2.resize(env_src.astype(np.float32), (ew, eh), interpolation=cv2.INTER_AREA)
m = env.max(axis=2)
e = np.where(m > 1e-32, np.floor(np.log2(np.maximum(m, 1e-32))) + 1, -128).astype(np.int32)
sc = np.where(m > 1e-32, np.ldexp(1.0, 8 - e), 0)
mant = np.clip(np.floor(env * sc[..., None]), 0, 255).astype(np.uint8)
rgbe = np.dstack([mant, np.where(m > 1e-32, e + 128, 0).astype(np.uint8)])
co = zlib.compressobj(9, zlib.DEFLATED, -15); comp = co.compress(rgbe.tobytes()) + co.flush()
meta = {'w': ew, 'h': eh, 'sun': [round(float(x), 4) for x in d], 'sunColor': [round(float(x), 4) for x in col], 'sunE': round(Erem, 4), 'coherence': round(spread, 3)}
js = (f"/* Lighting for the '{pid}' background: a {ew} x {eh} equirectangular map in Radiance RGBE (raw deflate, base64), area-averaged\n"
      f"   from the HDRI {credit}. The brightest lights are taken out of the map and given back as one\n"
      f"   directional light (sun: direction in the three.js equirectangular convention, sunColor: linear, unit luminance,\n"
      f"   sunE: irradiance in the map's units), so that the model casts the shadow the panorama shows. */\n"
      f"export const ENV = {json.dumps(meta)};\n"
      f"export const DATA = '{base64.b64encode(comp).decode()}';\n")
open(f'{out}/env-{pid}.js', 'w').write(js)
print(f'  jpg {os.path.getsize(f"{out}/bg-{pid}.jpg")//1024} KB, env js {os.path.getsize(f"{out}/env-{pid}.js")//1024} KB')
