import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector2,
  WebGLRenderer
} from 'three'
import { createAerial, createCampus } from './campus'
import { AERIAL_PHOTO, GATE_PHOTO } from './modelling'
import { createStudents } from './student'

const LG_BREAKPOINT = 1024
const MIN_PIXEL_RATIO = 0.85
const SLOW_FRAME = 0.024
const NEAR = 0.5

// The opening, in seconds: over the school from the air, down through a cloud, then up to the gate
const CLOUD_START = 1.6
const CLOUD_FULL = 2.3
const CLOUD_END = 3.1
const ARRIVE_SECONDS = 5.2

const GATE_CENTER = 629
const GATE_WIDTH = 1130
const GATE_DISTANCE = 10

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const smooth = (t) => t * t * (3 - 2 * t)
const easeOut = (t) => 1 - (1 - t) ** 3

/** Room for the picture left of the form (see the margins in AdminLogin). */
function freeWidth(width) {
  return window.innerWidth >= LG_BREAKPOINT ? width - 430 - Math.max(32, width * 0.06) : width
}

/** Part of the gate photo to show: { left, top, scale }, with `scale` in screen pixels per photo pixel. */
function gateFrame(width, height) {
  const free = freeWidth(width)
  const wide = window.innerWidth >= LG_BREAKPOINT
  const scale = wide ? Math.min(height / 1203, (free * 1.08) / GATE_WIDTH) : Math.max(height / 1190, width / 2600)
  const bottom = Math.max(1243, Math.min(1300, height / scale + 40))
  return { left: Math.max(-500, GATE_CENTER - free / 2 / scale), top: bottom - height / scale, scale }
}

/** Fills the page with the aerial photo, with the school gate in the free space. */
function aerialFrame(width, height) {
  const scale = Math.max(width / 1900, height / 1000)
  const left = Math.min(2040 - width / scale, Math.max(0, AERIAL_PHOTO.cx - freeWidth(width) / 2 / scale))
  return { left, top: 1050 - height / scale, scale }
}

/**
 * Points `camera` so that, standing where the photo was taken, it shows exactly
 * the framed part. The view is shifted, not turned, which keeps the posts upright.
 */
function aim(camera, photo, { left, top, scale }, width, height) {
  const k = NEAR / photo.focal
  const x0 = (left - photo.cx) * k
  const y1 = (photo.cy - top) * k
  camera.projectionMatrix.makePerspective(x0, x0 + (width / scale) * k, y1, y1 - (height / scale) * k, NEAR, 6000, camera.coordinateSystem)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

/**
 * Starts the login background in `container`. Resolves once the first frame is
 * drawn, with a function that stops it and frees everything.
 */
export async function startSchoolScene(container, { signal }) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const detailed = window.innerWidth >= LG_BREAKPOINT

  const renderer = new WebGLRenderer({ antialias: true })
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const parts = []
  const release = () => {
    for (const part of parts) part.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  const keep = async (part) => {
    const created = await part
    parts.push(created)
    return created
  }

  const loaded = await Promise.allSettled([
    keep(createCampus(anisotropy)),
    keep(createStudents(detailed ? 20 : 12, anisotropy)),
    reducedMotion ? null : keep(createAerial(anisotropy))
  ])
  const failed = loaded.find(({ status }) => status === 'rejected')
  if (signal.aborted || failed) {
    release()
    if (failed) throw failed.reason
    return () => {}
  }
  const [campus, students, aerial] = loaded.map(({ value }) => value)

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, detailed ? 2 : 1.75))
  renderer.autoClear = false
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'

  const scene = new Scene()
  scene.add(campus.group, students.group)

  // Light as in the photo: a high midday sun, slightly behind the photographer
  scene.add(new HemisphereLight(0xe6eeff, 0xcfc4ae, 2.7))
  const sun = new DirectionalLight(0xfff1da, 3.6)
  sun.position.set(-7, 26, -7)
  sun.target.position.set(0, 0, -20)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 24, bottom: -16, near: 1, far: 60 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 3
  const shadows = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ color: 0x0b1733, opacity: 0.7 }))
  shadows.rotation.x = -Math.PI / 2
  shadows.position.set(0, 0.012, -30)
  shadows.receiveShadow = true
  scene.add(sun, sun.target, shadows)

  const aerialScene = new Scene()
  if (aerial) aerialScene.add(aerial.group)

  const camera = new PerspectiveCamera()
  const pointer = new Vector2()
  const drift = new Vector2()
  let time = 0
  let opening = reducedMotion ? ARRIVE_SECONDS : 0

  const drawGate = (width, height) => {
    const arrive = easeOut(clamp01((opening - CLOUD_FULL) / (ARRIVE_SECONDS - CLOUD_FULL)))
    const x = reducedMotion ? 0 : Math.sin(time * 0.24) * 0.32 + drift.x * 0.32
    const back = 2.4 * (1 - arrive) + (reducedMotion ? 0 : (1 - Math.cos(time * 0.17)) * 0.16)
    camera.position.set(x, GATE_PHOTO.height + drift.y * 0.1, back)
    const frame = gateFrame(width, height)
    // Hold the gate in place while the camera moves sideways, so the school behind it shifts
    frame.left -= (GATE_PHOTO.focal * x) / (GATE_DISTANCE + back)
    aim(camera, GATE_PHOTO, frame, width, height)
    campus.update(time)
    students.update(time)
    renderer.render(scene, camera)
  }

  const drawAerial = (width, height) => {
    const t = clamp01(opening / CLOUD_FULL)
    const forward = smooth(t * 0.5 + 0.12) - smooth(0.12)
    camera.position.set(0, AERIAL_PHOTO.height * (1 - 0.42 * forward), -52 * forward)
    aim(camera, AERIAL_PHOTO, aerialFrame(width, height), width, height)
    aerial.setCloud(
      smooth(clamp01((opening - CLOUD_START) / (CLOUD_FULL - CLOUD_START))),
      1 - smooth(clamp01((opening - CLOUD_FULL) / (CLOUD_END - CLOUD_FULL)))
    )
    renderer.clearDepth()
    renderer.render(aerialScene, camera)
  }

  const draw = () => {
    const width = container.clientWidth || 1
    const height = container.clientHeight || 1
    renderer.clear()
    if (!aerial || opening > CLOUD_FULL) drawGate(width, height)
    if (aerial && opening < CLOUD_END) drawAerial(width, height)
  }

  const resize = () => {
    renderer.setSize(container.clientWidth || 1, container.clientHeight || 1, false)
    draw()
  }

  let last = 0
  let pace = 1 / 60
  let frames = 0
  let framesTime = 0
  let beforeCut = null
  let adapting = true
  // Below about 40 frames a second, draw fewer pixels, for as long as that helps
  const adapt = (delta) => {
    framesTime += delta
    if (++frames < 45) return
    const average = framesTime / frames
    frames = framesTime = 0
    const ratio = renderer.getPixelRatio()
    if (beforeCut && average > beforeCut.average * 0.93) {
      renderer.setPixelRatio(beforeCut.ratio)
      adapting = false
    } else if (average > SLOW_FRAME && ratio > MIN_PIXEL_RATIO) {
      beforeCut = { average, ratio }
      renderer.setPixelRatio(Math.max(MIN_PIXEL_RATIO, ratio * 0.8))
    } else {
      beforeCut = null
    }
  }
  const frame = (now) => {
    // Long pauses (such as a hidden tab) must not make the students jump
    const delta = Math.min(0.15, last ? (now - last) / 1000 : 0)
    last = now
    if (adapting) adapt(delta)
    // Screens refresh evenly but frame times jitter; an averaged step keeps the walk even
    pace += (delta - pace) * 0.15
    time += pace
    opening += pace
    drift.lerp(pointer, 1 - Math.exp(-delta * 2.5))
    draw()
  }
  const onPointerMove = (e) => {
    if (e.pointerType === 'touch') return
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)
  }

  // Send the gate scene to the graphics card now, so the opening does not stutter
  drawGate(container.clientWidth || 1, container.clientHeight || 1)
  container.append(renderer.domElement)
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()
  if (!reducedMotion) {
    window.addEventListener('pointermove', onPointerMove)
    renderer.setAnimationLoop(frame)
  }

  return () => {
    renderer.setAnimationLoop(null)
    observer.disconnect()
    window.removeEventListener('pointermove', onPointerMove)
    shadows.geometry.dispose()
    shadows.material.dispose()
    sun.dispose()
    release()
  }
}
