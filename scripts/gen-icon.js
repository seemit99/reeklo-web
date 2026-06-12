// Reeklo 앱 아이콘 생성 — 16x16 픽셀아트를 16배 확대해 256x256 PNG로 인코딩
// 실행: node scripts/gen-icon.js → build/icon.png
const zlib = require('zlib')
const fs = require('fs')
const path = require('path')

// 팔레트 (게임 테마: 보라 타일 + 시안 미소 픽셀 캐릭터)
const PALETTE = {
  '.': [0, 0, 0, 0],          // 투명
  'D': [91, 33, 182, 255],    // 진보라 테두리 #5b21b6
  'P': [124, 58, 237, 255],   // 보라 #7c3aed
  'L': [139, 92, 246, 255],   // 밝은 보라 하이라이트 #8b5cf6
  'W': [255, 255, 255, 255],  // 흰자
  'B': [26, 26, 46, 255],     // 눈동자 #1a1a2e
  'C': [34, 211, 238, 255],   // 시안 미소 #22d3ee
}

const GRID = [
  '..DDDDDDDDDDDD..',
  '.DLLLLLLLLLLLLD.',
  'DLLPPPPPPPPPPLLD',
  'DLPPPPPPPPPPPPLD',
  'DPPPWWPPPPWWPPPD',
  'DPPPWBPPPPWBPPPD',
  'DPPPBBPPPPBBPPPD',
  'DPPPPPPPPPPPPPPD',
  'DPPPPPPPPPPPPPPD',
  'DPPCPPPPPPPPCPPD',
  'DPPPCCPPPPCCPPPD',
  'DPPPPPCCCCPPPPPD',
  'DPPPPPPPPPPPPPPD',
  'DPPPPPPPPPPPPPPD',
  '.DPPPPPPPPPPPPD.',
  '..DDDDDDDDDDDD..',
]

const SCALE = 16
const SIZE = 16 * SCALE // 256

// RGBA 래스터 생성 (가장자리 픽셀 유지 = 픽셀아트 느낌)
const raster = Buffer.alloc(SIZE * SIZE * 4)
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const c = PALETTE[GRID[Math.floor(y / SCALE)][Math.floor(x / SCALE)]]
    const o = (y * SIZE + x) * 4
    raster[o] = c[0]; raster[o + 1] = c[1]; raster[o + 2] = c[2]; raster[o + 3] = c[3]
  }
}

// PNG 인코딩 (filter 0 + zlib)
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8  // bit depth
ihdr[9] = 6  // color type RGBA

const scanlines = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let y = 0; y < SIZE; y++) {
  const o = y * (SIZE * 4 + 1)
  scanlines[o] = 0 // filter: none
  raster.copy(scanlines, o + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(scanlines, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = path.join(__dirname, '..', 'build', 'icon.png')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, png)
console.log(`icon written: ${out} (${png.length} bytes, ${SIZE}x${SIZE})`)
