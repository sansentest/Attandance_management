import { Group } from 'three'
import { createGate } from './gate'
import { AERIAL_PHOTO, GATE_PHOTO, along, loadPhoto, photoMaterial, reliefMesh, steps } from './modelling'
import skyUrl from '../../../assets/admin-login/school-sky.webp'
import backUrl from '../../../assets/admin-login/school-back.webp'
import roadUrl from '../../../assets/admin-login/school-road.webp'
import gateUrl from '../../../assets/admin-login/school-gate.webp'
import aerialUrl from '../../../assets/admin-login/school-aerial.webp'

// Which part of the widened gate photo each picture holds
const SKY_BOX = [-520, -160, 2520, 900]
const BACK_BOX = [-520, 60, 2520, 908]
const ROAD_BOX = [-520, 880, 2520, 1420]
const AERIAL_BOX = [0, 0, 2040, 1059]

// The school building and trees run beside the road up to the main hall, so their
// distance follows from how far left or right of the road they are in the photo
const LEFT_SIDE = 10
const RIGHT_SIDE = 12
const HALL_DISTANCE = 200

function backdropDepth(px) {
  const { focal, cx } = GATE_PHOTO
  const side = px - cx
  if (side > 540) return along([[540, 28], [560, 14]], side)
  const width = side < 0 ? LEFT_SIDE : RIGHT_SIDE
  return Math.min(HALL_DISTANCE, (focal * width) / Math.max(1, Math.abs(side)))
}

function collect(group) {
  const materials = group.children.map((mesh) => mesh.material)
  return {
    group,
    update(time) {
      for (const material of materials) material.uniforms.time.value = time
    },
    dispose() {
      for (const { geometry, material } of group.children) {
        geometry.dispose()
        material.uniforms.photo.value.dispose()
        material.dispose()
      }
    }
  }
}

/** The school seen from the road: the gate photo taken apart and set up in real depth. */
export async function createCampus(anisotropy) {
  const [sky, back, road, gate] = await Promise.all(
    [skyUrl, backUrl, roadUrl, gateUrl].map((url) => loadPhoto(url, anisotropy))
  )
  const group = new Group()
  group.add(
    reliefMesh(GATE_PHOTO, [-2600, 4600], [-1600, 940], () => 420, photoMaterial(GATE_PHOTO, sky, SKY_BOX, { defines: { DRIFT: 1 } })),
    reliefMesh(
      GATE_PHOTO, [-2000, 4000], [896.5, 900, 910, 940, 1000, 1150, 1700],
      (_, py) => (GATE_PHOTO.focal * GATE_PHOTO.height) / (py - GATE_PHOTO.cy),
      photoMaterial(GATE_PHOTO, road, ROAD_BOX)
    ),
    reliefMesh(
      GATE_PHOTO, [...steps(-520, 500, 20), 512, 651, ...steps(655, 1115, 10), ...steps(1118, 1135, 4), 2520], [60, 908],
      backdropDepth, photoMaterial(GATE_PHOTO, back, BACK_BOX, { defines: { WIND: 1 }, alphaToCoverage: true })
    ),
    createGate(gate)
  )
  return collect(group)
}

/** The school from the air, laid out over flat ground; opens the scene. */
export async function createAerial(anisotropy) {
  const texture = await loadPhoto(aerialUrl, anisotropy)
  const { focal, cy, height } = AERIAL_PHOTO
  const material = photoMaterial(AERIAL_PHOTO, texture, AERIAL_BOX, { transparent: true })
  const group = new Group()
  group.add(
    reliefMesh(AERIAL_PHOTO, [-1500, 3600], [-1600, 72], () => (focal * height) / 30, material),
    reliefMesh(AERIAL_PHOTO, [-1500, 3600], [72, 90, 140, 260, 520, 1059, 1700], (_, py) => (focal * height) / (py - cy), material)
  )
  const { update, dispose } = collect(group)
  return {
    group,
    update,
    dispose,
    /** `haze` hides the photo in cloud; `opacity` then lifts the cloud. Both go from 0 to 1. */
    setCloud(haze, opacity) {
      material.uniforms.haze.value = haze
      material.uniforms.opacity.value = opacity
    }
  }
}
