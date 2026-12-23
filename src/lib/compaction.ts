export type Mode = 'sand' | 'ring'

export const STORAGE_KEY = 'tpd.v1'
export const MODE_NAMES: Record<Mode, string> = { sand: '灌砂法', ring: '环刀法' }
export const RD_MIN = 1.6
export const RD_MAX = 2.4
export const RD_STEP = 0.01

export const SAND_RS_MIN = '1.300'
export const SAND_RS_MAX = '1.500'
export const SAND_RS_DEFAULT = '1.300'

export interface SandForm {
  s_rs: string
  s_m4: string
  s_m1: string
  s_m2: string
  s_ms: string
  s_w: string
  s_rdmax: number
  s_req: string
}

export interface RingForm {
  r_v: string
  r_m0: string
  r_m1: string
  r_w: string
  r_rdmax: number
  r_req: string
}

export interface CalcSuccess {
  ok: true
  V: number
  rw: number
  rd: number
  K: number
  req: number
  w: number
  rdmax: number
  mNet?: number
}

export interface CalcFailure {
  ok: false
  msg: string
}

export type CalcResult = CalcSuccess | CalcFailure

export function defaultSand(): SandForm {
  return {
    s_rs: SAND_RS_DEFAULT,
    s_m4: '120.0',
    s_m1: '3500.0',
    s_m2: '2080.0',
    s_ms: '2100.0',
    s_w: '12.5',
    s_rdmax: 1.95,
    s_req: '93',
  }
}

export function defaultRing(): RingForm {
  return {
    r_v: '200',
    r_m0: '150.0',
    r_m1: '560.0',
    r_w: '12.5',
    r_rdmax: 1.95,
    r_req: '93',
  }
}

export function fx(v: number, d: number): string {
  return Number.isFinite(v) ? v.toFixed(d) : '—'
}

export function clampRD(v: number): number {
  if (!Number.isFinite(v)) return 1.95
  return Math.min(RD_MAX, Math.max(RD_MIN, Math.round(v * 100) / 100))
}

export function parseNum(raw: string): number {
  const v = parseFloat(raw.trim())
  return Number.isFinite(v) ? v : NaN
}

export function sanitizeNumber(raw: string): string {
  return raw.replace(/[^\d.]/g, '')
}

function calcSand(f: SandForm): CalcResult {
  const rs = parseNum(f.s_rs)
  const m1 = parseNum(f.s_m1)
  const m2 = parseNum(f.s_m2)
  const m4 = parseNum(f.s_m4) || 0
  const ms = parseNum(f.s_ms)
  const w = parseNum(f.s_w)
  const rdmax = f.s_rdmax
  const req = parseNum(f.s_req)

  const miss: string[] = []
  if (!(rs > 0)) miss.push('标准砂密度')
  if (!(m1 > 0)) miss.push('灌砂前质量 m1')
  if (!(m2 > 0)) miss.push('灌砂后质量 m2')
  if (!(ms > 0)) miss.push('湿土质量')
  if (!(w >= 0)) miss.push('含水率')
  if (!(rdmax > 0)) miss.push('最大干密度')
  if (!(req > 0)) miss.push('要求压实度')
  if (miss.length) return { ok: false, msg: '待填：' + miss.join('、') }

  const mNet = m1 - m2 - m4
  if (!(mNet > 0)) return { ok: false, msg: '净灌砂质量 ≤ 0，请核对 m1 / m2 / 锥体砂质量' }

  const V = mNet / rs
  const rw = ms / V
  const rd = rw / (1 + w / 100)
  return { ok: true, V, rw, rd, K: (rd / rdmax) * 100, req, w, rdmax, mNet }
}

function calcRing(f: RingForm): CalcResult {
  const V = parseNum(f.r_v)
  const m0 = parseNum(f.r_m0)
  const m1 = parseNum(f.r_m1)
  const w = parseNum(f.r_w)
  const rdmax = f.r_rdmax
  const req = parseNum(f.r_req)

  const miss: string[] = []
  if (!(V > 0)) miss.push('环刀体积')
  if (!(m0 > 0)) miss.push('环刀质量')
  if (!(m1 > 0)) miss.push('环刀+湿土质量')
  if (!(w >= 0)) miss.push('含水率')
  if (!(rdmax > 0)) miss.push('最大干密度')
  if (!(req > 0)) miss.push('要求压实度')
  if (miss.length) return { ok: false, msg: '待填：' + miss.join('、') }

  if (!(m1 > m0)) return { ok: false, msg: '环刀+湿土质量应大于环刀质量' }

  const rw = (m1 - m0) / V
  const rd = rw / (1 + w / 100)
  return { ok: true, V, rw, rd, K: (rd / rdmax) * 100, req, w, rdmax }
}

export function calculate(mode: Mode, sand: SandForm, ring: RingForm): CalcResult {
  return mode === 'sand' ? calcSand(sand) : calcRing(ring)
}

export function nowStr(): string {
  const d = new Date()
  const p = (n: number) => (n < 10 ? '0' : '') + n
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function makeCopyText(mode: Mode, r: CalcSuccess, Kr: number, pass: boolean): string {
  const lines = [
    '压实度检测 · ' + MODE_NAMES[mode],
    `压实度 K = ${Kr.toFixed(1)}%  ${pass ? '合格' : '不合格'}`,
    `要求 ≥ ${r.req.toFixed(1)}%`,
    `干密度 ${fx(r.rd, 2)} g/cm³`,
    `最大干密度 ${fx(r.rdmax, 2)} g/cm³`,
    `含水率 ${fx(r.w, 1)}%`,
  ]
  if (mode === 'sand') lines.push(`试坑体积 ${fx(r.V, 1)} cm³`)
  lines.push(nowStr())
  return lines.join('\n')
}

function normalizeRs(raw: string): string {
  const m = /^(\d+)\.(\d{1,3})$/.exec(raw)
  if (!m) return SAND_RS_DEFAULT
  const int = m[1]
  const dec = m[2].padEnd(3, '0')
  const value = Number(int) * 1000 + Number(dec)
  return value >= parseValue(SAND_RS_MIN) && value <= parseValue(SAND_RS_MAX) ? `${int}.${dec}` : SAND_RS_DEFAULT
}

function parseValue(s: string): number {
  const m = /^(\d+)\.(\d{1,3})$/.exec(s)
  return m ? Number(m[1]) * 1000 + Number(m[2].padEnd(3, '0')) : 1300
}

export function loadSaved(): { mode: Mode; sand: SandForm; ring: RingForm } | null {
  let raw: string | null = null
  try { raw = localStorage.getItem(STORAGE_KEY) } catch { return null }
  if (!raw) return null

  let d: Record<string, unknown>
  try { d = JSON.parse(raw) } catch { return null }
  if (!d || typeof d !== 'object') return null

  const str = (key: string, fallback: string): string => {
    const v = d[key]
    return typeof v === 'string' && v !== '' ? sanitizeNumber(v) : fallback
  }
  const rd = (key: string, fallback: number): number => {
    const v = d[key]
    const n = typeof v === 'string' || typeof v === 'number' ? parseNum(String(v)) : NaN
    return clampRD(Number.isFinite(n) ? n : fallback)
  }

  const sand = defaultSand()
  sand.s_rs = normalizeRs(str('s_rs', sand.s_rs))
  sand.s_m4 = str('s_m4', sand.s_m4)
  sand.s_m1 = str('s_m1', sand.s_m1)
  sand.s_m2 = str('s_m2', sand.s_m2)
  sand.s_ms = str('s_ms', sand.s_ms)
  sand.s_w = str('s_w', sand.s_w)
  sand.s_rdmax = rd('s_rdmax', sand.s_rdmax)
  sand.s_req = str('s_req', sand.s_req)

  const ring = defaultRing()
  ring.r_v = str('r_v', ring.r_v)
  ring.r_m0 = str('r_m0', ring.r_m0)
  ring.r_m1 = str('r_m1', ring.r_m1)
  ring.r_w = str('r_w', ring.r_w)
  ring.r_rdmax = rd('r_rdmax', ring.r_rdmax)
  ring.r_req = str('r_req', ring.r_req)

  const mode: Mode = d.__mode === 'ring' ? 'ring' : 'sand'
  return { mode, sand, ring }
}

export function saveState(mode: Mode, sand: SandForm, ring: RingForm): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...sand,
      s_rdmax: sand.s_rdmax.toFixed(2),
      ...ring,
      r_rdmax: ring.r_rdmax.toFixed(2),
      __mode: mode,
    }))
  } catch { /* ignore quota / privacy errors */ }
}
