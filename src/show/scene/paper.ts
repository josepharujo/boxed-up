import * as THREE from 'three'

// Everything made of paper gets its surface here. It's all drawn by code, so there is nothing to load.

export const INK = '#1b1820'

/** The same "random" numbers every time, so a box always looks the same. */
export function dice(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** When a browser needs memory, it can take away what was drawn here. As soon as there's room again, it's drawn once more. */
export function drawing(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'), paint = () => draw(canvas.getContext('2d')!)
  Object.assign(canvas, { width, height })
  paint()
  const texture = new THREE.CanvasTexture(canvas)
  canvas.addEventListener('contextrestored', () => { paint(); texture.needsUpdate = true })
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Plain cardboard. White stands for the paper's own color, so any shade of brown can go over it. */
export function cardboard(): THREE.CanvasTexture {
  const size = 1024
  const texture = drawing(size, size, (pen) => {
    const random = dice(7)
    pen.fillStyle = '#f3f0ec'
    pen.fillRect(0, 0, size, size)
    for (let i = 0; i < 260; i++) {
      const x = random() * size, y = random() * size, r = 50 + random() * 150
      // Any darker, and they would look like stains on somebody's face.
      const isDark = random() < 0.5, tone = isDark ? '120,80,40' : '255,255,255', cloud = pen.createRadialGradient(x, y, 0, x, y, r)
      cloud.addColorStop(0, `rgba(${tone},${isDark ? 0.018 : 0.05})`)
      cloud.addColorStop(1, `rgba(${tone},0)`)
      pen.fillStyle = cloud
      pen.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // The waves inside show through the sheet a little.
    for (let x = 0; x < size; x += 16) {
      const wave = pen.createLinearGradient(x, 0, x + 16, 0)
      wave.addColorStop(0, 'rgba(110,70,35,.035)')
      wave.addColorStop(0.5, 'rgba(255,255,255,.05)')
      wave.addColorStop(1, 'rgba(110,70,35,.035)')
      pen.fillStyle = wave
      pen.fillRect(x, 0, 16, size)
    }
    // Short fibers, lying every which way.
    pen.lineCap = 'round'
    for (let i = 0; i < 9000; i++) {
      const x = random() * size, y = random() * size, long = 2 + random() * 7, turn = random() * Math.PI
      pen.strokeStyle = random() < 0.5 ? `rgba(110,66,30,${0.05 + random() * 0.09})` : `rgba(255,255,255,${0.08 + random() * 0.16})`
      pen.lineWidth = 0.6 + random()
      pen.beginPath()
      pen.moveTo(x, y)
      pen.quadraticCurveTo(x + long / 2, y + (random() - 0.5) * 4, x + long * Math.cos(turn), y + long * Math.sin(turn))
      pen.stroke()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** The end of a flap, seen from the side: two sheets with a wave between them. */
export function waves(count: number): THREE.CanvasTexture {
  const width = count * 32
  return drawing(width, 32, (pen) => {
    pen.fillStyle = '#8d5f35'
    pen.fillRect(0, 0, width, 32)
    pen.strokeStyle = '#e9bf8a'
    pen.lineWidth = 5
    pen.beginPath()
    for (let x = -4; x <= width + 4; x += 2) pen.lineTo(x, 16 + 9.5 * Math.sin((x / 32) * Math.PI * 2))
    pen.stroke()
    pen.fillStyle = '#e4b880'
    pen.fillRect(0, 0, width, 6)
    pen.fillRect(0, 26, width, 6)
  })
}

/** The label on every box. It doesn't say more than it should. */
export function shippingLabel(): THREE.CanvasTexture {
  return drawing(768, 508, (pen) => {
    const random = dice(21)
    pen.fillStyle = '#fffefa'
    pen.beginPath()
    if (pen.roundRect) pen.roundRect(2, 2, 764, 504, 26)
    else pen.rect(2, 2, 764, 504)
    pen.fill()
    pen.fillStyle = INK
    pen.font = '800 104px "DM Sans"'
    pen.letterSpacing = '-3px'
    pen.fillText('To: you', 44, 134)
    pen.font = '500 50px "DM Sans"'
    pen.letterSpacing = '-1px'
    pen.fillText('From: also you', 46, 212)
    pen.fillRect(44, 250, 680, 7)
    for (let x = 48; x < 700;) {
      const bar = 4 + Math.floor(random() * 4) * 5
      pen.fillRect(x, 290, Math.min(bar, 716 - x), 168)
      x += bar + 5 + Math.floor(random() * 3) * 5
    }
  })
}

/** "This way up," printed straight onto the cardboard. */
export function thisWayUp(): THREE.CanvasTexture {
  return drawing(256, 256, (pen) => {
    pen.fillStyle = 'rgba(92,52,20,.78)'
    for (const x of [70, 186]) {
      pen.beginPath()
      for (const [dx, y] of [[0, 22], [46, 82], [17, 82], [17, 186], [-17, 186], [-17, 82], [-46, 82]] as const) pen.lineTo(x + dx, y)
      pen.closePath()
      pen.fill()
    }
    pen.fillRect(22, 208, 212, 18)
  })
}

/** Helps to build shapes point by point. */
export function shapeFrom(at: number[], index: number[], more: Record<string, [number[], number]> = {}): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  for (const [name, [values, size]] of Object.entries(more)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  geometry.setIndex(index)
  if (!more.normal) geometry.computeVertexNormals()
  return geometry
}

/** The triangles of a grid, `row` points wide. */
export function grid(rows: number, row: number, first = 0, flip = false): number[] {
  const index: number[] = []
  for (let i = 1; i < rows; i++) for (let j = 1; j < row; j++) {
    const d = first + i * row + j, c = d - 1, b = d - row, a = b - 1
    index.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, c, b, d]))
  }
  return index
}
