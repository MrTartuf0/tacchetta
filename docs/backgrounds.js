// Panoramas shipped with the configurator. Each one has a tone-mapped JPEG shown behind the model and a small HDR
// lighting map (both made by tools/panorama.py from a CC0 HDRI), so reflections keep their real brightness and the
// model's shadow comes from the panorama's main light. rot: default rotation (degrees) that frames the scene nicely.
export const BACKGROUNDS = [
  { id: 'gym', jpg: './bg-gym.jpg', env: './env-gym.js', rot: 80 },   // "Climbing Gym", Poly Haven, CC0
  { id: 'rock', jpg: './bg-rock.jpg', env: './env-rock.js', rot: 193 }, // "Rock Theatre Viewpoint", Open HDRI, CC0
];

const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img')); i.src = src; });

export async function loadPanorama(THREE, bg) {
  const [img, mod] = await Promise.all([loadImage(new URL(bg.jpg, import.meta.url).href), import(new URL(bg.env, import.meta.url).href)]);
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
  let env = null;
  try { // lighting map: RGBE bytes, deflated; unpacked to half floats so highlights keep their real brightness
    const bytes = Uint8Array.from(atob(mod.DATA), (c) => c.charCodeAt(0));
    const raw = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const { w, h } = mod.ENV, half = new Uint16Array(w * h * 4), toHalf = THREE.DataUtils.toHalfFloat, one = toHalf(1);
    for (let i = 0; i < w * h; i++) {
      const e = raw[4 * i + 3], k = e ? 2 ** (e - 136) : 0;
      half[4 * i] = toHalf(raw[4 * i] * k); half[4 * i + 1] = toHalf(raw[4 * i + 1] * k); half[4 * i + 2] = toHalf(raw[4 * i + 2] * k); half[4 * i + 3] = one;
    }
    env = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    env.colorSpace = THREE.LinearSRGBColorSpace; env.flipY = true; env.minFilter = env.magFilter = THREE.LinearFilter; env.generateMipmaps = false;
    env.mapping = THREE.EquirectangularReflectionMapping; env.needsUpdate = true;
  } catch (e) { console.warn('lighting map unavailable, lighting from the photo', e); }
  const E = mod.ENV;
  // without the lighting map the lights are still in the photo: keep the directional light gentle then
  return { kind: 'equirect', tex, env, sun: E.sun, sunColor: E.sunColor, sunE: env ? E.sunE : 0.9, coherence: E.coherence ?? 0.5 };
}
