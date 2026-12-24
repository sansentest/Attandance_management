import { GATE_PHOTO, along, photoMaterial, reliefMesh, steps } from './modelling'

/** Part of the (widened) gate photo that school-gate.webp holds. */
const BOX = [-520, 90, 2520, 1150]

// Distance in metres of what stands at each photo column: the left wall, the front
// and inner side of each post, the open gate leaves, and the right wall
const POSTS = [[-520, 10.9], [126, 10.9], [131, 10], [250, 10], [280, 11], [310, 10], [940, 10], [979, 10.4], [1010, 9.7], [1129, 9.7], [1134, 9.85], [2520, 9.85]]
const LEAVES = [[-520, 10.9], [126, 10.9], [131, 10], [250, 10], [279, 10.9], [298, 12.2], [874, 13.3], [975, 10.5], [1010, 9.7], [1129, 9.7], [1134, 9.85], [2520, 9.85]]
// The roof slopes from its ridge out to the eaves, then the soffit runs back to the posts
const ROOF = [[186, 10.7], [285, 9.6], [340, 8.9], [360, 8.9], [440, 10]]

function depthAt(px, py) {
  const post = along(POSTS, px)
  if (py < 440) {
    const roof = along(ROOF, py)
    return py < 360 ? roof : roof + ((post - 10) * (py - 360)) / 80
  }
  return post + (along(LEAVES, px) - post) * along([[640, 0], [735, 1]], py)
}

/** The school gate, its walls and its open metal leaves, as a relief of the photo. */
export function createGate(texture) {
  const material = photoMaterial(GATE_PHOTO, texture, BOX, { alphaToCoverage: true })
  const columns = [...new Set([...steps(-520, 126, 160), ...steps(131, 1134, 12), 250, 280, 298, 874, 979, 1010, 1129, ...steps(1134, 2520, 200)])].sort((a, b) => a - b)
  const rows = [...new Set([...steps(90, 1150, 20), 186, 285, 340, 360, 440])].sort((a, b) => a - b)
  return reliefMesh(GATE_PHOTO, columns, rows, depthAt, material)
}
