import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector4
} from 'three'

/**
 * How a photo was taken: `focal` in pixels, the vanishing point (`cx`, `cy`) and
 * the camera height in metres. The photo's camera stands at x = 0, z = 0 and
 * looks along -z, so every pixel can be put back at its real place in 3D.
 */
export const GATE_PHOTO = { focal: 1260, cx: 575, cy: 885, height: 1.94 }
export const AERIAL_PHOTO = { focal: 1500, cx: 1075, cy: 42, height: 60 }

/** World position of photo pixel (px, py) at `depth` metres from the camera. */
export function unproject({ focal, cx, cy, height }, px, py, depth) {
  return [((px - cx) * depth) / focal, height - ((py - cy) * depth) / focal, -depth]
}

/** World position to picture coordinates (0 to 1) inside the part `box` = [x0, y0, x1, y1] of a photo. */
function projector({ focal, cx, cy, height }, [x0, y0, x1, y1]) {
  const w = x1 - x0
  const h = y1 - y0
  return new Matrix4().set(
    focal / w, 0, -(cx - x0) / w, 0,
    0, focal / h, -(y1 - cy) / h, (-focal * height) / h,
    0, 0, 0, 0,
    0, 0, -1, 0
  )
}

export async function loadPhoto(url, anisotropy) {
  const texture = await new TextureLoader().loadAsync(url)
  texture.colorSpace = SRGBColorSpace
  texture.premultiplyAlpha = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = anisotropy
  return texture
}

const vertexShader = /* glsl */ `
  uniform mat4 projector;
  varying vec4 photoPosition;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    photoPosition = projector * world;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D photo;
  uniform float time;
  uniform float opacity;
  uniform float haze;
  uniform vec4 box;
  varying vec4 photoPosition;
  void main() {
    vec2 uv = photoPosition.xy / photoPosition.w;
    vec2 size = box.zw - box.xy;
    #ifdef DRIFT
      uv.x += sin(time * 0.02) * 50.0 / size.x;
    #endif
    #ifdef WIND
      vec2 at = vec2(box.x + uv.x * size.x, box.w - uv.y * size.y);
      vec4 still = texture2D(photo, uv);
      // Only leaves (greener than they are red or blue) move with the wind
      float leaf = smoothstep(0.004, 0.05, still.g - max(still.r, still.b));
      vec2 sway = vec2(
        sin(time * 1.5 + at.x * 0.021 + at.y * 0.013) + 0.6 * sin(time * 3.1 + at.x * 0.09 - at.y * 0.05),
        0.6 * sin(time * 2.2 + at.x * 0.06 + at.y * 0.04)
      ) * leaf * 1.5;
      // The flag, near pixel (592, 728), waves from its pole outwards
      vec2 flag = at - vec2(577.0, 728.0);
      float cloth = step(0.0, flag.x) * step(flag.x, 34.0) * step(abs(flag.y), 24.0);
      sway.y += cloth * sin(flag.x * 0.24 - time * 6.0) * 2.4 * flag.x / 30.0;
      uv += vec2(sway.x, -sway.y) / size;
    #endif
    gl_FragColor = texture2D(photo, uv);
    if (gl_FragColor.a < 0.03) discard;
    gl_FragColor.rgb /= gl_FragColor.a;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.78, 0.88, 1.0), haze);
    gl_FragColor.a *= opacity;
    #include <colorspace_fragment>
  }
`

/** Surfaces that show the photo exactly where the photo's camera saw it. */
export function photoMaterial(photo, texture, box, { defines = {}, ...options } = {}) {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines,
    uniforms: {
      photo: { value: texture },
      projector: { value: projector(photo, box) },
      box: { value: new Vector4(...box) },
      time: { value: 0 },
      opacity: { value: 1 },
      haze: { value: 0 }
    },
    side: DoubleSide,
    ...options
  })
}

/** A surface through a grid of photo pixels; `depthAt(px, py)` gives its distance. */
export function reliefMesh(photo, columns, rows, depthAt, material) {
  const positions = []
  const index = []
  for (const py of rows) {
    for (const px of columns) positions.push(...unproject(photo, px, py, depthAt(px, py)))
  }
  const n = columns.length
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  return new Mesh(geometry, material)
}

/** Value at `x` on a line through sorted [position, value] points. */
export function along(points, x) {
  if (x <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [x1, v1] = points[i]
    if (x <= x1) {
      const [x0, v0] = points[i - 1]
      return v0 + ((v1 - v0) * (x - x0)) / (x1 - x0)
    }
  }
  return points[points.length - 1][1]
}

export function steps(from, to, step) {
  const count = Math.ceil((to - from) / step)
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
}
