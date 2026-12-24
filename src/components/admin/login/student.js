import { AnimationMixer, CatmullRomCurve3, Color, Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import girlAUrl from '../../../assets/admin-login/student-girl-a.glb?url'
import girlBUrl from '../../../assets/admin-login/student-girl-b.glb?url'
import boyAUrl from '../../../assets/admin-login/student-boy-a.glb?url'
import boyBUrl from '../../../assets/admin-login/student-boy-b.glb?url'

// `stride`: metres the full-size model walks in one round of its walking animation;
// `height`: its height in metres. The animations walk on the spot and repeat without a gap.
const MODELS = [
  { url: girlAUrl, stride: 1.457, height: 1.74 },
  { url: boyAUrl, stride: 1.496, height: 1.83 },
  { url: girlBUrl, stride: 1.63, height: 1.76 },
  { url: boyBUrl, stride: 1.438, height: 1.81 }
]
const BAG_COLORS = ['#3f6fd0', '#50555f', '#d0434f', '#38a39b', '#7a63d8', '#e0a03a']
const WALK_SPEED = 1.15
// Further away than this (in metres) a student is drawn with the light model
const DETAIL_DISTANCE = 22
const SHADOW_DISTANCE = 45

/** Along the wall on either side, through the gate and up the school road. */
function walkingPath(side, lane) {
  const left = side < 0
  const path = new CatmullRomCurve3([
    new Vector3(left ? -9 : 13.5, 0, -8.35 + lane * 0.25),
    new Vector3(left ? -4.4 : 5.2, 0, -8.2 + lane * 0.25),
    new Vector3(lane + side * 1.1, 0, -9),
    new Vector3(lane, 0, -12),
    new Vector3(lane, 0, -40),
    new Vector3(lane * 0.8, 0, -78)
  ], false, 'centripetal')
  // Fine steps, so the walking speed stays even along the curve
  path.arcLengthDivisions = 1500
  return path
}

function release(root) {
  root.traverse((node) => {
    if (!node.isMesh) return
    node.geometry.dispose()
    for (const material of [node.material].flat()) {
      material.map?.dispose()
      material.dispose()
    }
  })
}

/** `count` students in school uniform who keep walking into the school. */
export async function createStudents(count, anisotropy) {
  const loader = new GLTFLoader()
  const models = await Promise.all(MODELS.map(async ({ url, stride, height }) => {
    const { scene, animations } = await loader.loadAsync(url)
    scene.traverse((node) => {
      if (!node.isMesh) return
      node.frustumCulled = false
      node.material.map.anisotropy = anisotropy
      node.material.metalness = 0
      if (node.material.name === 'strap') node.material.color.set('#3b3f4a')
      if (node.material.transparent) {
        // Loose hair: hard edges sort and cast shadows correctly
        Object.assign(node.material, { transparent: false, depthWrite: true, alphaTest: 0.45 })
      }
    })
    return { scene, stride, height, clip: animations[0] }
  }))

  const group = new Group()
  const bagMaterials = []
  const pairs = Math.ceil(count / 2)
  // Friends walk in pairs, one slightly ahead; more come from the left, as the form covers the right
  const walkers = Array.from({ length: count }, (_, i) => {
    const pair = Math.floor(i / 2)
    const second = i % 2
    const side = pair % 3 === 1 ? 1 : -1
    const model = models[(i + pair) % models.length]
    const root = clone(model.scene)
    root.traverse((node) => {
      if (!node.isMesh) return
      if (node.material.name !== 'bag') return
      node.material = node.material.clone()
      node.material.color = new Color(BAG_COLORS[(i * 5 + pair) % BAG_COLORS.length])
      bagMaterials.push(node.material)
    })
    group.add(root)
    const path = walkingPath(side, 0.25 + side * (second ? 1.45 : 0.6))
    const mixer = new AnimationMixer(root)
    mixer.clipAction(model.clip).play()
    return {
      path,
      root,
      mixer,
      near: root.getObjectByName('near'),
      far: root.getObjectByName('far'),
      length: path.getLength(),
      size: (1.56 + ((i * 7) % 5) * 0.025) / model.height,
      cycle: model.clip.duration / model.stride,
      start: (pair / pairs) + 0.075,
      ahead: second * 0.35 + ((i * 3) % 4) * 0.08
    }
  })

  const behind = new Vector3()
  const beyond = new Vector3()
  return {
    group,
    update(time) {
      for (const { path, root, mixer, near, far, length, size, cycle, start, ahead } of walkers) {
        const distance = start * length + ahead + time * WALK_SPEED
        const t = (distance % length) / length
        path.getPointAt(t, root.position)
        // Face the way ahead over about one step, so turns are gradual
        path.getPointAt(Math.max(0, t - 0.4 / length), behind)
        path.getPointAt(Math.min(1, t + 0.7 / length), beyond)
        root.rotation.y = Math.atan2(beyond.x - behind.x, beyond.z - behind.z)
        // Shrink away at the far end of the road instead of vanishing
        root.scale.setScalar(size * Math.max(0.001, Math.min(1, (1 - t) * 25)))
        mixer.setTime((distance / size) * cycle)
        const away = -root.position.z
        near.visible = away < DETAIL_DISTANCE
        far.visible = !near.visible
        for (const mesh of (near.visible ? near : far).children) mesh.castShadow = away < SHADOW_DISTANCE
      }
    },
    dispose() {
      for (const { mixer, root } of walkers) mixer.uncacheRoot(root)
      for (const { scene } of models) release(scene)
      for (const material of bagMaterials) material.dispose()
    }
  }
}
