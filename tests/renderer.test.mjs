import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { PerspectiveCamera, Scene, ShaderMaterial, Vector3 } from 'three'
import * as Surume3D from '../.build/renderer.js'

// Run the same game scripts as the phone. Only Canvas 2D painting is stubbed.
const source = ['world', 'graphics', 'stage', 'actors']
  .map(name => readFileSync('.build/' + name + '.js', 'utf8')).join('\n')
function game() {
  const ink = new Proxy({}, { get: () => () => {} })
  const document = { createElement: () => ({ getContext: () => ink }) }
  return runInNewContext(source + `
    ;({player, camera, trace, buildStage, buildPlayer, fire, projectiles, shots, mapUV, movePlayer})
  `, { document, Surume3D })
}

test('the stage is one indexed geometry with both canvas UVs and solid colors', () => {
  const geometry = game().buildStage().geometry()
  assert.ok(geometry.isBufferGeometry && geometry.index)
  const { position, normal, color, uv } = geometry.attributes
  assert.equal(position.count, normal.count)
  assert.equal(position.count, color.count)
  assert.equal(position.count, uv.count)
  assert.ok(position.array.every(Number.isFinite))
  assert.ok(normal.array.every(Number.isFinite))
  assert.equal(uv.getX(0), 0)
  assert.equal(uv.getY(0), 1440)
  assert.ok(uv.array.includes(-1))
})

test('the starter stripe and a new shot both create climbable surfaces', () => {
  const g = game(), p = g.player
  g.buildStage()
  p.dive = true
  for (let i = 0; i < 90; i++) g.movePlayer(1/60, -.458, .889)
  assert.equal(p.y, 2.2)
  Object.assign(p, { x: 1.06, y: 0, z: 2, dive: false, pitch: -.08 })
  g.fire(g.camera(2), false)
  const hit = g.shots[0].hit
  assert.equal(hit.face, 0)
  assert.equal(hit.block.x, 2.1)
  const patches = []
  g.projectiles(.5, {effects:{reset(){},ball(){}},patch:(...rect)=>patches.push(rect)})
  assert.equal(patches.length, 1)
  assert.ok(patches[0][1] >= 1440)
  Object.assign(p, { x: hit.pos[0], dive: true })
  for (let i = 0; i < 47; i++) g.movePlayer(1/60, 0, 1)
  assert.equal(p.y, hit.block.h)
})

test('the Three.js crosshair ray agrees with the hit test after turning and rotating the phone', () => {
  const g = game(), lens = new PerspectiveCamera()
  for (const [aspect, yaw, pitch] of [[844/390, 0, -.245], [390/844, 1.4, -.3], [2, -2, .24]]) {
    Object.assign(g.player, { yaw, pitch })
    const view = g.camera(aspect)
    Surume3D.aimCamera(lens, view, aspect)
    lens.updateMatrixWorld()
    const hit = g.trace(view.eye, view.forward, 36)
    const point = new Vector3(...hit.pos).project(lens)
    assert.ok(Math.hypot(point.x, point.y) < 1e-6)
    const right = new Vector3(...view.right).multiplyScalar(view.scale * aspect)
    const edge = right.add(lens.position).add(new Vector3(...view.forward)).project(lens)
    assert.ok(Math.abs(edge.x - 1) < 1e-6)
  }
})

test('walking, aiming, diving and wall occlusion reuse the player meshes', () => {
  const g = game()
  const hero = Surume3D.createHero(g.buildPlayer(), new ShaderMaterial())
  const shapes = () => {
    const items = []
    hero.root.traverse(node => { if (node.isMesh) items.push(node.geometry.uuid) })
    return items
  }
  const initial = shapes()
  Object.assign(g.player, { yaw: 1.1, pitch: -.5, walking: 1, step: Math.PI / 2 })
  const view = g.camera(2)
  hero.update(g.player, .4, view.dist, 1)
  assert.ok(hero.body.visible && !hero.swimmer.visible)
  const direction = new Vector3(0, 0, -1)
  hero.root.updateMatrixWorld()
  direction.transformDirection(hero.gun.matrixWorld)
  assert.ok(direction.distanceTo(new Vector3(...view.forward)) < 1e-6)
  hero.update(g.player, .5, .8, 0)
  assert.ok(!hero.body.visible && !hero.swimmer.visible)
  g.player.dive = true
  hero.update(g.player, .6, 3, 0)
  assert.ok(!hero.body.visible && hero.swimmer.visible)
  assert.deepEqual(shapes(), initial)
})

test('bombs and shots use instances and patch only the area around each impact', () => {
  const g = game(), scene = new Scene(), patches = []
  const effects = Surume3D.createEffects(scene, new ShaderMaterial(), g.buildPlayer().bomb)
  const gpu = { effects, patch: (...rect) => patches.push(rect) }
  const view = g.camera(2)
  g.fire(view, false)
  g.fire(view, true)
  const [shot, bomb] = g.shots
  const step = () => { g.projectiles(1/60, gpu); effects.upload() }
  step()
  assert.ok(scene.children.every(m => m.isInstancedMesh && m.visible))
  assert.equal(scene.children.reduce((n, m) => n + m.count, 0), 3)
  for (let i = 0; i < 100; i++) step()
  assert.ok(scene.children.every(m => m.count === 0 && !m.visible))
  assert.equal(patches.length, 2)
  for (const { hit } of [shot, bomb]) {
    const [x, y] = g.mapUV(hit.pos[0], hit.pos[2])
    assert.ok(patches.some(([u, v, w, h]) => w < 450 && h < 450 &&
      Math.abs(u + w/2 - x) < 1 && Math.abs(v + h/2 - y) < 1))
  }
})
