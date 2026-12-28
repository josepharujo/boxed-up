import * as THREE from 'three'

// The stage: one flat color, soft light from the top left, and a camera. While things move, it draws quickly. As soon
// as they rest, it draws the same picture again and again, moves the light a little each time, and shows the average.
// That gives the soft shadows of a photo studio. Then it stops drawing, so a resting slide costs no battery.

/** How many drawings make up the finished picture. Slow devices make do with half of them. */
export const FINE = 48, FAIR = 24
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
/** The lamp is as large as a window: this far from its middle to its edge. */
const LAMP = 1.5
/** How dark a shadow gets. */
const DARK = 0.8

/** Normally the floor ends far behind the camera. */
export const FAR_AWAY = 60

/** For a shader: a number from 0 to 1 for every pixel, which looks random but is always the same. */
const GRAIN = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))'

/** For a shader: whether light gets to a point of a shadow map. */
const LIT = `
  #ifdef BY_HAND
    uniform highp sampler2D map; float lit(vec3 spot) { return step(spot.z, textureLod(map, spot.xy, 0.0).r); }
  #else
    uniform highp sampler2DShadow map; float lit(vec3 spot) { return texture(map, spot); }
  #endif
`

/** Eyes and eyebrows are on their own layer, so the box can still blink on top of a finished picture. */
export const LIVE = 1
/** Nothing is ever put on this layer. */
const NOTHING = 31

export interface View {
  /** The point the camera looks at. */
  at: [number, number, number]
  /** Where the camera stands, in degrees: how far to the right, and how high up. */
  turn: number
  high: number
  far?: number
  /** How many pixels one unit of the scene gets on the screen. */
  unit: number
  /** Where on the screen the point belongs, in pixels. */
  x: number
  y: number
  /** How far around the point shadows are drawn. */
  reach: number
}

export interface Colors { ground: string; shadow: string }

/** How many pixels are drawn for each one of the page. Nobody needs more than 2, and on a large screen that would be too
 * many for the memory. */
export const densityFor = (width: number, height: number): number => Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3.4e6 / (width * height)))

export class Stage {
  /** Called when the browser had taken the memory away, as phones do with a page in the background, and gives it back.
   * Everything has to be drawn again then. */
  again: () => void = () => {}
  /** FINE or FAIR. */
  enough = FINE
  /** Whether the shadow on the floor is soft while things move, too. */
  isSoft = true
  readonly scene = new THREE.Scene()
  readonly size = { width: 1, height: 1 }
  /** Everything that belongs to the slide of the moment. */
  private props = new THREE.Group()
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 0.5, 120)
  private readonly renderer: THREE.WebGLRenderer
  private readonly key = new THREE.DirectionalLight(0xfff6ea, 2.75)
  private readonly keyFrom = new THREE.Vector3(-3.9, 5.2, 4.9)
  /** One spot of the sky at a time. */
  private readonly sky = new THREE.DirectionalLight(0xffffff, 0)
  private readonly skyLight = 3
  private readonly fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1)
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>
  private readonly fineFloor: THREE.ShadowMaterial
  private readonly quickFloor: THREE.ShaderMaterial
  private readonly shades = new Set<THREE.ShadowMaterial>()
  private readonly forgotten = new WeakSet<THREE.Group>()
  /** The color that spreads over the whole stage from one point: which one, from where, and how far it has come. */
  private readonly flood = { other: { value: new THREE.Color() }, from: { value: new THREE.Vector2() }, reach: { value: 0 } }
  private readonly backdrop: THREE.ShaderMaterial
  /** The shadow on the floor, for the quick drawing. It's worked out in a small picture of its own, which has the time to
   * look at many points of the lamp. So it gets softer the farther it is from its box, just as in the finished one. */
  private readonly soft = new THREE.WebGLRenderTarget(192, 192, { depthBuffer: false })
  private readonly soften = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, lamp: { value: new THREE.Matrix4() }, way: { value: new THREE.Matrix3() }, top: { value: 1 } },
    vertexShader: 'uniform mat4 lamp; varying vec3 here; void main() { here = (lamp * modelMatrix * vec4(position, 1.0)).xyz; gl_Position = vec4(here.xy * 2.0 - 1.0, 0.0, 1.0); }',
    fragmentShader: `${LIT} uniform mat3 way; uniform float top; varying vec3 here;
      void main() {
        float dark = 0.0, spin = 6.2831853 * ${GRAIN};
        for (int i = 0; i < 8; i++) {
          // On the way to this point of the lamp, is there anything between here and there?
          float side = sqrt((float(i) + 0.5) / 8.0), turn = float(i) * 2.39996323 + spin, hit = 0.0;
          vec3 to = way * vec3(cos(turn) * side, 1.0, sin(turn) * side);
          for (float low = 0.01, high = 0.12; low < top && hit < 1.0; low = high, high = low * 2.2 + 0.1) {
            vec2 spot = (here + to * (low + high) * 0.5).xy;
            float under = lit(vec3(spot, here.z + to.z * low));
            // The steps overlap, or some light would slip through between them.
            if (under < 1.0) hit = max(hit, lit(vec3(spot, here.z + to.z * (high * 1.7 + 0.15))) - under);
          }
          dark += hit;
        }
        gl_FragColor = vec4(dark / 8.0);
      }`,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  })
  private readonly ground: THREE.Mesh
  /** A copy of the quick drawing. The finished picture starts with it, so nobody sees it begin. */
  private quick = new THREE.FramebufferTexture(4, 4)
  private readonly sample = target()
  private readonly sum = target(false)
  private readonly add = pass('uniform sampler2D one; void main() { gl_FragColor = texture2D(one, at); }', { one: null }, true)
  private readonly mix = pass(`uniform sampler2D quick, sum; uniform float count, part, much;
    void main() { gl_FragColor = vec4(mix(sRGBTransferEOTF(texture2D(quick, at)).rgb, texture2D(sum, at).rgb / count, part), much);
    #include <colorspace_fragment>
    // A shadow this soft gets darker so slowly that the single steps would show as large, faint patches. Half a step of
    // grain hides them.
    gl_FragColor.rgb += (${GRAIN} - 0.5) / 255.0;
    }`, { quick: null, sum: null, count: 1, part: 0, much: 1 })
  private readonly sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly canRefine: boolean
  private readonly shadow = new THREE.Color()
  private view: View = { at: [0, 0, 0], turn: 0, high: 10, unit: 100, x: 0, y: 0, reach: 3 }
  private count = 0
  /** Whether the last picture that was shown is still there. */
  private isKept = false

  /** Throws if the browser can't draw in 3D. */
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    // Checking a program means waiting for it.
    this.renderer.debug.checkShaderErrors = false
    // Without a picture, the page behind it has the right color, and the words are still there.
    canvas.addEventListener('webglcontextlost', () => { canvas.style.visibility = 'hidden' })
    canvas.addEventListener('webglcontextrestored', () => {
      canvas.style.visibility = ''
      this.count = 0
      this.isKept = false
      this.castSoftly()
      this.again()
    })
    this.renderer.localClippingEnabled = true
    this.canRefine = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float')
    for (const light of [this.key, this.sky]) {
      light.castShadow = true
      light.shadow.mapSize.set(1536, 1536)
      light.shadow.normalBias = 0.006
      light.shadow.bias = -0.0002
      light.layers.enableAll()
      this.scene.add(light, light.target)
    }
    this.fill.layers.enableAll()
    this.backdrop = this.paint('#ffffff')
    this.backdrop.vertexShader = 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }'
    this.backdrop.depthTest = this.backdrop.depthWrite = false
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.backdrop)
    backdrop.frustumCulled = false
    backdrop.renderOrder = -1000
    this.castSoftly()
    this.fineFloor = this.shade()
    this.quickFloor = new THREE.ShaderMaterial({
      uniforms: { color: { value: this.fineFloor.color }, soft: { value: this.soft.texture }, lamp: this.soften.uniforms.lamp! },
      vertexShader: 'uniform mat4 lamp; varying vec2 spot; void main() { vec4 here = modelMatrix * vec4(position, 1.0); spot = (lamp * here).xy; gl_Position = projectionMatrix * viewMatrix * here; }',
      fragmentShader: `uniform vec3 color; uniform sampler2D soft; varying vec2 spot;
        void main() {
          vec2 one = 0.9 / vec2(textureSize(soft, 0)), rim = min(spot, 1.0 - spot);
          float dark = texture2D(soft, spot + one * vec2(-1.0, -0.4)).r + texture2D(soft, spot + one * vec2(0.4, -1.0)).r + texture2D(soft, spot + one * vec2(1.0, 0.4)).r + texture2D(soft, spot + one * vec2(-0.4, 1.0)).r;
          gl_FragColor = vec4(color, dark * 0.25 * ${DARK.toFixed(2)} * smoothstep(0.0, 0.04, min(rim.x, rim.y)));
          #include <colorspace_fragment>
        }`,
      transparent: true,
    })
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), this.fineFloor)
    this.ground = new THREE.Mesh(this.floor.geometry, this.soften)
    this.ground.frustumCulled = false
    this.floor.receiveShadow = true
    this.scene.add(this.fill, backdrop, this.floor, this.props)
    this.sheet.frustumCulled = false
    if (!this.canCompare()) {
      this.renderer.shadowMap.type = THREE.BasicShadowMap
      this.soften.defines.BY_HAND = 1
    }
  }

  /** Asks the graphics chip a question with a known answer: is there light in front of a wall, and none behind it? Some
   * say "no light" to everything, such as the one in Apple's simulated iPhone. Then the box would stand in the dark, so
   * the shaders have to compare the distances themselves. */
  private canCompare(): boolean {
    const { renderer, renderer: { state: { buffers } } } = this, said = new Uint8Array(8)
    const wall = new THREE.DepthTexture(1, 1), room = new THREE.WebGLRenderTarget(1, 1, { depthTexture: wall }), answer = new THREE.WebGLRenderTarget(2, 1)
    wall.compareFunction = THREE.LessEqualCompare
    wall.minFilter = wall.magFilter = THREE.LinearFilter
    buffers.depth.setClear(0.5)
    renderer.setRenderTarget(room)
    renderer.clear()
    buffers.depth.setClear(1)
    const ask = pass(`${LIT} void main() { gl_FragColor = vec4(lit(vec3(0.5, 0.5, at.x))); }`, { map: wall })
    this.run(ask, answer)
    renderer.readRenderTargetPixels(answer, 0, 0, 2, 1, said)
    renderer.setRenderTarget(null)
    for (const one of [wall, room, answer, ask]) one.dispose()
    return said[0]! > 200 && said[4]! < 50
  }

  /** Puts another slide on the stage. */
  set({ props, colors: { ground, shadow }, edge }: { props: THREE.Group; colors: Colors; edge?: number }): void {
    this.scene.remove(this.props)
    this.scene.add(this.props = props)
    this.backdrop.uniforms.color!.value.set(ground)
    this.shadow.set(shadow)
    for (const shade of this.shades) shade.color.copy(this.shadow)
    this.fill.groundColor.set('#ffe9d2').lerp(new THREE.Color(ground), 0.35).multiplyScalar(0.95)
    this.flood.reach.value = 0
    this.edge = edge ?? FAR_AWAY
    this.count = 0
    this.isKept = false
  }

  /** A flat color that takes part when another color floods the stage. */
  paint(color: string): THREE.ShaderMaterial {
    const { other, from, reach } = this.flood
    return new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) }, other, from, reach },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 color, other; uniform vec2 from; uniform float reach;
        void main() { float inside = clamp(reach - distance(gl_FragCoord.xy, from) + 0.5, 0.0, 1.0);
        gl_FragColor = vec4(mix(color, other, reach > 0.0 ? inside : 0.0), 1.0);
        #include <colorspace_fragment>
        }`,
    })
  }

  /** Something that shows only the shadows that fall on it. */
  shade(): THREE.ShadowMaterial {
    const shade = new THREE.ShadowMaterial({ opacity: DARK })
    shade.color.copy(this.shadow)
    this.shades.add(shade)
    return shade
  }

  /** Lets another color spread from a point on the screen. `part` goes from 0 to 1, when it covers everything. */
  spread(from: { x: number; y: number }, part: number, before: Colors, after: Colors): void {
    const { density, size: { width, height } } = this
    this.flood.other.value.set(after.ground)
    this.flood.from.value.set(from.x * density, (height - from.y) * density)
    this.flood.reach.value = part * density * (Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y)) + 2)
    for (const shade of this.shades) shade.color.set(before.shadow).lerp(new THREE.Color(after.shadow), part)
  }

  /** Where the floor ends toward us. */
  set edge(z: number) { this.floor.position.z = z - 60 }

  resize(width: number, height: number, density: number): void {
    Object.assign(this.size, { width, height })
    this.renderer.setPixelRatio(density)
    this.renderer.setSize(width, height, false)
    // The canvas rounds down, and all of them have to be the same.
    const wide = Math.floor(width * density), high = Math.floor(height * density)
    for (const one of [this.sample, this.sum]) one.setSize(wide, high)
    this.quick.dispose()
    this.quick = new THREE.FramebufferTexture(wide, high)
    this.count = 0
    this.isKept = false
  }

  /** Takes the whole picture away, or brings it back. */
  hide(isHidden: boolean): void { this.renderer.domElement.hidden = isHidden }

  /** What has just been drawn. It's only there until the browser shows the next picture. */
  get picture(): HTMLCanvasElement { return this.renderer.domElement }

  get density(): number { return this.renderer.getPixelRatio() }

  look(view: View): void { this.view = view }

  /** Where a point of the scene is on the screen, in pixels. */
  where(point: THREE.Vector3): { x: number; y: number } {
    this.aim(0, 0)
    const { x, y } = point.clone().project(this.camera)
    return { x: ((x + 1) / 2) * this.size.width, y: ((1 - y) / 2) * this.size.height }
  }

  /** The quick drawing, for everything that moves. `before` is how much of the finished picture still covers it. Inside a
   * box, the two don't have the same light, and nobody should see it change. */
  draw(before = 0): void {
    this.count = 0
    this.light(null)
    this.aim(0, 0)
    this.camera.layers.enableAll()
    this.renderer.setRenderTarget(null)
    this.renderer.render(this.scene, this.camera)
    if (before && this.isKept) this.cover(before)
    else this.isKept = false
  }

  /** Adds one more drawing to the finished picture. Gives false once it's as good as it gets. */
  refine(): boolean {
    if (!this.canRefine || this.isFinished) return false
    const { renderer, scene, camera } = this
    if (this.count === 0) {
      this.draw()
      renderer.copyFramebufferToTexture(this.quick)
      renderer.setRenderTarget(this.sum)
      renderer.setClearColor(0, 0)
      renderer.clear()
    }
    camera.layers.set(0)
    const n = this.count + 1, fine = this.density
    this.light(n)
    this.aim((evenly(n, 2) - 0.5) / fine, (evenly(n, 3) - 0.5) / fine)
    renderer.setRenderTarget(this.sample)
    renderer.render(scene, camera)
    this.add.uniforms.one!.value = this.sample.texture
    this.run(this.add, this.sum)
    this.count = n
    this.show()
    return !this.isFinished
  }

  /** True once there's a finished picture to draw a blink on. */
  get isFinished(): boolean { return this.count >= this.enough }

  /** Shows the picture so far. */
  show(): void {
    if (!this.count) return this.draw()
    const { count, part, quick, sum } = this.mix.uniforms
    quick!.value = this.quick
    sum!.value = this.sum.texture
    count!.value = this.count
    part!.value = THREE.MathUtils.smoothstep(this.count, this.enough / 8, this.enough * 0.875)
    this.cover(1)
    this.isKept = true
  }

  /** Puts that picture over everything, and the eyes on top of it. */
  private cover(much: number): void {
    const { mix, camera, renderer, scene } = this
    mix.uniforms.much!.value = much
    this.run(mix, null)
    this.light(null)
    this.aim(0, 0)
    camera.layers.set(LIVE)
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(scene, camera)
    renderer.autoClear = true
  }

  /** Gets a slide ready before it's needed. The graphics chip needs a program for every kind of surface, and making one
   * takes long enough to stutter. That would happen right when something appears for the first time: at the punchline. */
  async prepare(props: THREE.Group): Promise<void> {
    const { renderer, camera, scene } = this
    if (renderer.getContext().isContextLost()) return
    camera.layers.enableAll()
    let fine: Promise<unknown> | undefined
    if (this.canRefine) {
      // The fine drawings have more light, and need other programs.
      this.light(1)
      renderer.setRenderTarget(this.sample)
      fine = renderer.compileAsync(props, camera, scene)
    }
    // This has to come last. The program for a shadow depends on how many lights there were the time before.
    this.light(null)
    renderer.setRenderTarget(null)
    await Promise.all([renderer.compileAsync(props, camera, scene), fine])
    if (this.canRefine && !this.forgotten.has(props)) this.rehearse(props)
  }

  /** Draws a slide with everything in it, where nobody sees it. That gets the shadows and the textures ready, too. */
  private rehearse(props: THREE.Group): void {
    const { renderer, camera, scene, props: now } = this, hidden: THREE.Object3D[] = []
    props.traverse((one) => { if (!one.visible) { one.visible = true; hidden.push(one) } })
    scene.remove(now)
    scene.add(props)
    camera.layers.enableAll()
    this.light(1)
    renderer.setRenderTarget(this.sample)
    renderer.render(scene, camera)
    // An empty drawing with the usual light, or the next one would need shadow programs for the light of this one.
    this.light(null)
    camera.layers.set(NOTHING)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    scene.remove(props)
    scene.add(now)
    for (const one of hidden) one.visible = false
  }

  /** Frees the memory of a slide. What it shares with others stays, and so do the programs, because the next slides need
   * the same ones. */
  forget(props: THREE.Group): void {
    this.forgotten.add(props)
    props.traverse((one) => {
      const { geometry, material } = one as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.ShadowMaterial>
      for (const thing of [geometry, ...(material && 'map' in material ? [material.map, material.bumpMap, material.emissiveMap] : [])]) if (thing && !thing.userData.isShared) thing.dispose()
      if (material instanceof THREE.ShadowMaterial) this.shades.delete(material)
      if (one instanceof THREE.InstancedMesh) one.dispose()
    })
  }

  dispose(): void {
    this.forget(this.props)
    for (const one of [this.quick, this.sample, this.sum, this.soft]) one.dispose()
    this.renderer.dispose()
  }

  /** The soft shadow needs the one of the lamp. It has to be ready before the picture is begun, because stopping in the
   * middle of that costs more than the shadow itself. A renderer that gets its memory back starts without this. */
  private castSoftly(): void {
    const { shadowMap } = this.renderer, cast = shadowMap.render.bind(shadowMap)
    shadowMap.render = (lights, scene, camera) => {
      cast(lights, scene, camera)
      if (scene === this.scene && this.floor.material === this.quickFloor && camera.layers.test(this.floor.layers)) this.shadeFloor()
    }
  }

  /** Works out the soft shadow on the floor. */
  private shadeFloor(): void {
    const { renderer, ground, key: { shadow }, soften: { uniforms: { map, lamp, way, top } } } = this, { x, y, z } = this.keyFrom
    if (!shadow.map) return
    map!.value = shadow.map.depthTexture
    lamp!.value.copy(shadow.matrix)
    // How far a ray moves for every step up: toward the middle of the lamp, and from there to its edge.
    way!.value.setFromMatrix4(shadow.matrix).multiply(new THREE.Matrix3(LAMP / y, x / y, 0, 0, 1, 0, 0, z / y, LAMP / y))
    top!.value = this.view.reach * 1.2
    ground.position.copy(shadow.camera.position).setY(0)
    ground.updateMatrixWorld()
    const { autoClear } = renderer, to = renderer.getRenderTarget()
    renderer.autoClear = false
    renderer.setRenderTarget(this.soft)
    renderer.render(ground, this.flat)
    renderer.setRenderTarget(to)
    renderer.autoClear = autoClear
  }

  private run(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.sheet.material = material
    this.renderer.autoClear = false
    this.renderer.setRenderTarget(to)
    this.renderer.render(this.sheet, this.flat)
    this.renderer.autoClear = true
  }

  /** The light for a quick drawing, or for the drawing with this number. */
  private light(n: number | null): void {
    const { key, sky, fill, view: { at, reach } } = this
    key.position.copy(this.keyFrom)
    this.floor.material = n === null && this.isSoft ? this.quickFloor : this.fineFloor
    if (n === null) {
      key.shadow.radius = 4
      sky.visible = false
      fill.color.setScalar(this.skyLight * 0.42)
      fill.intensity = 1
    } else {
      // The lamp is as large as a window, and the sky is everywhere. Both are covered in a spiral, like the seeds of a
      // sunflower, so no two drawings have their light from nearly the same place.
      const seed = (n * 29) % this.enough, from = (seed + 0.5) / this.enough, turn = seed * GOLDEN, wide = Math.sqrt(from) * LAMP
      key.position.x += Math.cos(turn) * wide
      key.position.z += Math.sin(turn) * wide
      key.shadow.radius = 1.5
      // None of it comes from low down, or the floor would be full of long, faint shadows. The ground's own light makes
      // up for that on the sides of things.
      const up = Math.sqrt(0.25 + 0.75 * from), out = Math.sqrt(1 - up * up)
      sky.position.set(Math.cos(turn) * out, up, Math.sin(turn) * out).multiplyScalar(8)
      sky.intensity = (this.skyLight * 0.5) / up
      sky.shadow.radius = 1.5
      sky.visible = true
      fill.color.setScalar(0)
      fill.intensity = 1.7
    }
    const far = Math.max(1, reach / 4)
    for (const light of [key, sky]) {
      light.position.multiplyScalar(far).add(new THREE.Vector3(...at))
      light.target.position.set(...at)
      const box = light.shadow.camera
      box.left = box.bottom = -reach
      box.right = box.top = reach
      box.near = 0.1
      box.far = 18 * far + reach
      box.updateProjectionMatrix()
    }
  }

  /** Points the camera. `dx` and `dy` move the picture by less than a pixel, which smooths its edges. */
  private aim(dx: number, dy: number): void {
    const { camera, size: { width, height }, view: { at, turn, high, far = 11, unit, x, y } } = this
    const a = THREE.MathUtils.degToRad(turn), e = THREE.MathUtils.degToRad(high)
    camera.position.set(at[0] + Math.sin(a) * Math.cos(e) * far, at[1] + Math.sin(e) * far, at[2] + Math.cos(a) * Math.cos(e) * far)
    camera.lookAt(...at)
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / (unit * far)))
    camera.aspect = width / height
    camera.far = far * 3 + 40
    camera.setViewOffset(width, height, width / 2 - x + dx, height / 2 - y + dy, width, height)
    camera.updateMatrixWorld()
  }
}

const target = (depthBuffer = true) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer })

/** A step that works on the whole picture at once. */
function pass(fragment: string, values: Record<string, unknown>, adds = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 at; ${fragment}`,
    uniforms: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }])),
    depthTest: false, depthWrite: false, transparent: true,
    ...(adds ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : {}),
  })
}

/** Numbers from 0 to 1 that spread out evenly, always the same ones. */
function evenly(n: number, base: number): number {
  let part = 1, sum = 0
  for (let i = n; i > 0; i = Math.floor(i / base)) { part /= base; sum += part * (i % base) }
  return sum
}
