import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture,
  DepthTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, GLSL3,
  Group, InstancedMesh, LessEqualCompare, LinearFilter, LinearSRGBColorSpace, Matrix4, Mesh,
  PerspectiveCamera, Quaternion, RingGeometry, Scene, ShaderMaterial,
  SphereGeometry, Uint8BufferAttribute, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget
} from 'three'
import { vertexShader, fragmentShader, shadowVertex } from './light.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The ink canvas and the palette both contain display RGB values. The shader
// lights those values directly, including on unpaintable surfaces (UV = -1).
function tint(geometry, color, uv) {
  const n = parseInt(color.slice(1), 16)
  const colors = new Uint8Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = n >> 16
    colors[i + 1] = n >> 8
    colors[i + 2] = n
  }
  geometry.setAttribute('color', new Uint8BufferAttribute(colors, 3, true))
  if (uv) geometry.setAttribute('uv', new Float32BufferAttribute(uv.flat(), 2))
  else if (geometry.attributes.uv) geometry.attributes.uv.array.fill(-1)
  else geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(colors.length / 3 * 2).fill(-1), 2))
  return geometry
}

const up = new Vector3(0, 1, 0)

// Assemble each rigid part once. The entire yard is one indexed mesh.
export class Model {
  parts = []

  /** @param {V} a @param {V} b @param {V} c @param {V} d @param {string} color @param {UV[]} [uv] @param {V} [normal] */
  quad(a, b, c, d, color, uv, normal) {
    const g = new BufferGeometry()
    g.setIndex([0, 1, 2, 2, 3, 0])
    g.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...d], 3))
    if (normal) g.setAttribute('normal', new Float32BufferAttribute([...normal, ...normal, ...normal, ...normal], 3))
    else g.computeVertexNormals()
    this.parts.push(tint(g, color, uv))
  }

  /** @param {V} p @param {V} size @param {string} color */
  box(p, size, color) {
    this.parts.push(tint(new BoxGeometry(...size).translate(...p), color))
  }

  /** @param {V} p @param {V} radii @param {string} color */
  ball(p, radii, color, sides = 10) {
    const g = new SphereGeometry(1, sides, sides >> 1)
    this.parts.push(tint(g.scale(...radii).translate(...p), color))
  }

  /** @param {V} a @param {V} b @param {number} radius @param {string} color */
  rod(a, b, radius, color, end = radius, sides = 10) {
    const from = new Vector3(...a), to = new Vector3(...b)
    const axis = new Vector3().subVectors(to, from)
    const g = new CylinderGeometry(end, radius, axis.length(), sides)
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize()))
    this.parts.push(tint(g.translate(...from.lerp(to, .5).toArray()), color))
  }

  geometry() {
    const geometry = mergeGeometries(this.parts)
    if (!geometry) throw new Error('モデルを結合できませんでした。')
    this.parts.length = 0
    return geometry
  }
}

/** @param {ReturnType<typeof buildPlayer>} parts */
export function createHero(parts, material) {
  const root = new Group()
  const body = new Mesh(parts.body.geometry(), material)
  const gun = new Mesh(parts.gun.geometry(), material)
  const flash = new Mesh(parts.flash.geometry(), material)
  const swimmer = new Mesh(parts.swimmer.geometry(), material)
  root.add(body, swimmer)
  body.add(gun)
  gun.add(flash)

  const legShape = parts.leg.geometry(), shoeShape = parts.shoe.geometry()
  const down = new Vector3(0, -1, 0), axis = new Vector3()
  const legs = [-1, 1].map(side => {
    const leg = new Mesh(legShape, material), shoe = new Mesh(shoeShape, material)
    leg.position.set(side * .13, .56, 0)
    body.add(leg, shoe)
    return { side, leg, shoe }
  })

  const ripples = [parts.milk, parts.turquoise, parts.turquoise].map(color => {
    const geometry = new RingGeometry(.91, 1, 32).rotateX(-Math.PI / 2)
    const ring = new Mesh(tint(geometry, color), material)
    swimmer.add(ring)
    return ring
  })
  const bubble = tint(new SphereGeometry(.04, 6, 4), parts.milk)
  const bubbles = Array.from({length: 6}, () => new Mesh(bubble, material))
  swimmer.add(...bubbles)

  /** @param {typeof player} p @param {number} time @param {number} distance @param {number} kick */
  function update(p, time, distance, kick) {
    root.position.set(p.x, p.y, p.z)
    if (p.dive && p.climbFace >= 0) {
      // Local up points out of the wall, and the swimmer's nose points up.
      root.rotation.set(Math.PI / 2, p.climbFace * Math.PI / 2, 0, 'YXZ')
      root.translateY(-.29)
      root.position.y += .23
    } else {
      root.rotation.set(0, -p.yaw, 0)
    }
    swimmer.visible = p.dive
    body.visible = !p.dive && distance >= 1.12
    if (p.dive) {
      ripples.forEach((ring, i) => {
        const cycle = (time * 1.65 + i / 3) % 1
        ring.position.set(0, .02 + .013 * i, cycle * .08)
        ring.scale.setScalar(.27 + cycle * .6)
      })
      bubbles.forEach((drop, i) => {
        const f = (time * 2 + i / 6) % 1
        drop.position.set((i % 2 ? 1 : -1) * (.3 + f * .25), .05 + Math.sin(Math.PI * f) * .18, f * .8)
      })
      return
    }
    const stride = Math.sin(p.step) * p.walking
    body.position.y = .034 * Math.abs(stride) + .012 * Math.sin(time * 3)
    for (const { side, leg, shoe } of legs) {
      const step = side * stride, lift = .13 * Math.max(0, step)
      shoe.position.set(.18 * side, lift, step * .245)
      axis.set(.045 * side, -.37 + lift, step * .245)
      leg.scale.y = axis.length()
      leg.quaternion.setFromUnitVectors(down, axis.normalize())
    }
    gun.position.set(.55, .89, .045 + kick * .095)
    gun.rotation.x = p.pitch
    flash.visible = kick > .45
  }
  return { root, body, gun, swimmer, update }
}

// One draw call per effect type, independent of the number of splashes.
export function createEffects(scene, material, bombModel) {
  function batch(geometry, capacity) {
    const mesh = new InstancedMesh(geometry, material, capacity)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return mesh
  }
  const balls = batch(tint(new SphereGeometry(1, 8, 4), '#ffffff'), 512)
  const bombs = batch(bombModel.geometry(), 16)
  const matrix = new Matrix4(), tone = new Color()
  return {
    reset() { balls.count = bombs.count = 0 },
    /** @param {V} position @param {V} radii @param {string} color */
    ball(position, radii, color) {
      if (balls.count >= balls.instanceMatrix.count) return
      matrix.makeScale(...radii).setPosition(...position)
      balls.setMatrixAt(balls.count, matrix)
      tone.setHex(parseInt(color.slice(1), 16), LinearSRGBColorSpace)
      balls.setColorAt(balls.count++, tone)
    },
    /** @param {V} position */
    bomb(position) {
      if (bombs.count < bombs.instanceMatrix.count) {
        bombs.setMatrixAt(bombs.count++, matrix.makeTranslation(...position))
      }
    },
    upload() {
      for (const mesh of [balls, bombs]) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
          if (!attr) continue
          attr.clearUpdateRanges()
          attr.addUpdateRange(0, attr.itemSize * mesh.count)
          attr.needsUpdate = true
        }
      }
    }
  }
}

function bakeShadow(renderer, scene, camera, geometry) {
  const size = 1536
  const depthTexture = new DepthTexture(size, size)
  depthTexture.compareFunction = LessEqualCompare
  depthTexture.minFilter = depthTexture.magFilter = LinearFilter
  const shadow = new WebGLRenderTarget(size, size, { depthTexture })
  const depth = new ShaderMaterial({
    side: DoubleSide, colorWrite: false, vertexShader: shadowVertex,
    fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }'
  })
  const yard = new Mesh(geometry, depth)
  yard.frustumCulled = false
  scene.add(yard)
  renderer.setRenderTarget(shadow)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  depth.dispose()
  return { yard, depthTexture }
}

/** @param {ReturnType<typeof camera>} view @param {number} aspect */
export function aimCamera(lens, view, aspect) {
  const fov = Math.atan(view.scale) * 360 / Math.PI
  if (lens.fov !== fov || lens.aspect !== aspect) {
    lens.fov = fov
    lens.aspect = aspect
    lens.updateProjectionMatrix()
  }
  lens.position.fromArray(view.eye)
  const [x, y, z] = view.forward
  lens.lookAt(lens.position.x + x, lens.position.y + y, lens.position.z + z)
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {CanvasRenderingContext2D} ink
 * @param {Model} stage
 * @param {ReturnType<typeof buildPlayer>} parts
 */
export function createRenderer(canvas, ink, stage, parts) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  const scene = new Scene()
  const lens = new PerspectiveCamera(60, 1, .06, 160)
  const { yard, depthTexture } = bakeShadow(renderer, scene, lens, stage.geometry())
  const paint = new CanvasTexture(ink.canvas)
  paint.flipY = false
  paint.generateMipmaps = false
  paint.minFilter = LinearFilter
  renderer.initTexture(paint)
  const feet = new Vector3()
  const material = new ShaderMaterial({
    side: DoubleSide, glslVersion: GLSL3, vertexColors: true,
    vertexShader, fragmentShader,
    uniforms: {
      paint: { value: paint }, shade: { value: depthTexture },
      atlasSize: { value: ink.canvas.width }, feet: { value: feet }
    }
  })
  yard.material = material
  const hero = createHero(parts, material)
  scene.add(hero.root)
  const effects = createEffects(scene, material, parts.bomb)

  const patch = new DataTexture(), offset = new Vector2()
  return {
    effects,
    /** @param {number} width @param {number} height */
    resize(width, height) { renderer.setSize(width, height, false) },
    /** @param {number} x @param {number} y @param {number} w @param {number} h */
    patch(x, y, w, h) {
      // Upload only the dirty rectangle, never the entire 2048² canvas.
      const pixels = ink.getImageData(x, y, w, h)
      patch.image = { data: new Uint8Array(pixels.data.buffer), width: w, height: h }
      renderer.copyTextureToTexture(patch, paint, null, offset.set(x, y))
    },
    /** @param {ReturnType<typeof camera>} view @param {typeof player} p @param {number} time @param {number} kick */
    draw(view, p, time, kick) {
      aimCamera(lens, view, canvas.width / canvas.height)
      feet.set(p.x, p.y, p.z)
      hero.update(p, time, view.dist, kick)
      effects.upload()
      renderer.render(scene, lens)
    }
  }
}
