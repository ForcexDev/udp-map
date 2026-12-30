import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Manzana Oeste: Facultad de Educación (Vergara 210 / Sazié), Facultad de
// Comunicación y Letras (Vergara 240), Sede compartida Medicina y Salud
// (Av. Ejército Libertador 233 + Clínica Odontológica 219) y Facultad de
// Medicina · Sede 141 (Av. Ejército Libertador 141).
// ─────────────────────────────────────────────────────────────────────────────

const WHITE = '#F2F0EB'
const CREAM = '#E8E4DC'
const EDU_BRICK = '#574841'
const EDU_BRICK_LIGHT = '#6A584F'
const COM_BRICK = '#B56B4B'
const COM_BRICK_DARK = '#9C593D'
const MED_BRICK = '#9D6852'
const SLATE = '#4B5056'
const IRON = '#2B3038'
const CONCRETE = '#C7C1B7'
const WOOD = '#9B5F32'

function railing(f: Face, s0: number, s1: number, z0: number, z1: number, out: number, color = IRON) {
  f.slab(s0, s1, z0, z0 + 0.05, out - 0.05, out, color)
  f.slab(s0, s1, z1 - 0.05, z1, out - 0.05, out, color)
  const bars = Math.max(3, Math.round(((s1 - s0) * f.length) / 0.3))
  for (let i = 0; i <= bars; i++) {
    const c = s0 + ((s1 - s0) * i) / bars
    f.slab(...f.clampSpan(c, 0.04), z0, z1, out - 0.04, out, color)
  }
}

function udpPlaque(f: Face, center: number, z0: number, z1: number, out: number, width = 0.85) {
  f.box(...f.clampSpan(center, width), z0, z1, out, '#22252A')
  f.box(...f.clampSpan(center, width * 0.62), z0 + 0.2, z0 + 0.32, out + 0.03, '#D0D3D7')
  f.box(...f.clampSpan(center - 0.004, width * 0.24), z0 + 0.42, z0 + 0.54, out + 0.03, '#C22B38')
}

/** Ventana con remate en arco de medio punto (6 escalones). */
function archedWindow(
  f: Face,
  center: number,
  width: number,
  z0: number,
  z1: number,
  out: number,
  glassColor = '#7C9BB3',
  frameColor = WHITE,
) {
  const spring = z1 - width * 0.46
  f.box(...f.span(center, width + 0.26), z0, spring, out - 0.03, frameColor)
  f.glass(...f.span(center, width), z0 + 0.08, spring, out, glassColor)
  const steps = 6
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps
    const t1 = (i + 1) / steps
    const w = width * Math.cos(((t0 + t1) / 2) * (Math.PI / 2))
    const za = spring + t0 * (z1 - spring)
    const zb = spring + t1 * (z1 - spring)
    f.box(...f.span(center, w + 0.24), za, zb, out - 0.03, frameColor)
    f.glass(...f.span(center, Math.max(0.2, w)), za, zb, out, glassColor)
  }
}

// ── Facultad de Educación (Vergara 210 / esq. Sazié) ─────────────────────────

/**
 * Frente Vergara 210: ladrillo café oscuro, zócalo blanco, 2 ventanas a cada
 * lado del portal blanco retranqueado con doble puerta de madera, arco superior
 * y cornisa blanca bajo la mansarda oscura.
 */
export function educacionVergara(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, EDU_BRICK)
  f.box(0, 1, 0, 0.9, 0.24, WHITE)
  f.box(0, 1, eave - 0.42, eave, 0.44, WHITE)

  // Portal central blanco «210» con puerta doble de madera y gran arco superior.
  f.box(0.37, 0.56, 0, eave - 0.42, 0.22, WHITE)
  f.box(0.41, 0.52, 0, 3.0, 0.14, '#241F1B')
  f.box(0.39, 0.42, 0, 2.9, 0.28, WOOD)
  f.box(0.51, 0.54, 0, 2.9, 0.28, WOOD)
  archedWindow(f, 0.465, 2.05, 4.15, 6.45, 0.24, '#564336', WHITE)
  udpPlaque(f, 0.34, 1.85, 2.75, 0.28, 0.72)

  // 2 ventanas a cada lado en pisos 1 y 2.
  for (const c of [0.13, 0.27, 0.67, 0.83]) {
    f.box(...f.span(c, 2.1), 1.35, 1.5, 0.26, WHITE)
    f.glass(...f.span(c, 1.95), 1.5, 3.45, 0.2, '#6A8396')
    for (let b = 0; b < 5; b++) {
      f.box(...f.span(c, 1.95), 1.7 + b * 0.36, 1.76 + b * 0.36, 0.24, IRON)
    }
    f.box(...f.span(c, 2.1), 4.55, 4.7, 0.26, WHITE)
    f.glass(...f.span(c, 1.95), 4.7, 6.65, 0.2, '#7D9AB0')
  }
}

/**
 * Frente largo por Sazié: 4 módulos de ladrillo café oscuro entre pilastras,
 * ventanales corridos con reja horizontal en piso 1, ventanal continuo en piso 2
 * y cornisa blanca bajo las 8 buhardillas de la mansarda.
 */
export function educacionSazie(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, EDU_BRICK)
  f.box(0, 1, 0, 0.88, 0.24, WHITE)
  f.box(0, 1, eave - 0.42, eave, 0.44, WHITE)

  const bays = 4
  for (let i = 0; i <= bays; i++) {
    const s = 0.04 + (0.92 * i) / bays
    f.box(...f.clampSpan(s, 0.72), 0.88, eave - 0.42, 0.28, EDU_BRICK_LIGHT)
  }
  for (let i = 0; i < bays; i++) {
    const a = 0.065 + (0.92 * i) / bays
    const b = 0.015 + (0.92 * (i + 1)) / bays
    // Piso 1 con rejas horizontales.
    f.box(a, b, 1.35, 1.48, 0.26, WHITE)
    f.glass(a, b, 1.48, 3.45, 0.2, '#627A8D')
    for (let k = 0; k < 5; k++) {
      f.box(a, b, 1.7 + k * 0.36, 1.76 + k * 0.36, 0.24, IRON)
    }
    // Piso 2 con ventanal corrido.
    f.box(a, b, 4.5, 4.65, 0.26, WHITE)
    f.glass(a, b, 4.65, 6.65, 0.2, '#7D9AB0')
  }
}

// ── Facultad de Comunicación y Letras (Vergara 240) ──────────────────────────

/**
 * Frente Vergara 240 (5 pisos): ladrillo rojo-anaranjado, 12 almenas en el
 * remate superior, 11 ventanas cuadradas en pisos 3–5, pórtico de doble altura
 * a la izquierda con arco de medio punto, reja metálica cuadriculada y placa UDP.
 */
export function comunicacionVergara(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, COM_BRICK)
  f.box(0, 1, 0, 0.85, 0.22, '#E5E1D8')

  // Remate superior con 12 almenas de ladrillo (rasgo clásico de Vergara 240).
  for (let i = 0; i < 12; i++) {
    const c = 0.03 + (0.94 * i) / 11
    f.box(...f.clampSpan(c, 0.65), eave, eave + 0.95, 0.24, COM_BRICK_DARK)
  }

  // Pórtico de doble altura a la izquierda (s = 0.02..0.22): acceso, reja y arco.
  f.box(0.02, 0.22, 0, 7.6, 0.1, '#261E1B')
  f.box(0.02, 0.22, 3.3, 3.65, 0.26, '#E8E4DC')
  f.box(0.02, 0.22, 7.4, 7.75, 0.34, '#E8E4DC')
  // Ventana en arco de medio punto dentro del pórtico.
  archedWindow(f, 0.12, 3.2, 4.35, 6.45, 0.18, '#556C7D', COM_BRICK_DARK)
  // Reja metálica gris cuadriculada al frente del acceso.
  railing(f, 0.02, 0.21, 0.1, 2.35, 0.38, '#586068')
  f.box(0.02, 0.21, 0.9, 0.98, 0.39, '#586068')
  f.box(0.02, 0.21, 1.65, 1.73, 0.39, '#586068')
  udpPlaque(f, 0.24, 1.9, 2.7, 0.28, 0.78)

  // Planta baja derecha: 4 grandes paños horizontales de ventanas claras.
  for (const [a, b] of [
    [0.25, 0.32],
    [0.36, 0.51],
    [0.56, 0.72],
    [0.77, 0.93],
  ]) {
    f.box(a - 0.004, b + 0.004, 1.15, 3.45, 0.18, IRON)
    f.glass(a, b, 1.22, 3.38, 0.22, '#C7D3D8')
  }

  // Pisos 2, 3, 4 y 5: cuadrícula de ventanas cuadradas (9 en piso 2; 11 en pisos 3–5).
  const cols = 11
  for (let floor = 1; floor <= 4; floor++) {
    const z0 = 0.6 + floor * 3.65 + 1.1
    const z1 = z0 + 1.75
    const startCol = floor === 1 ? 2 : 0
    for (let i = startCol; i < cols; i++) {
      const c = 0.065 + (0.87 * i) / (cols - 1)
      f.box(...f.span(c, 1.55), z0 - 0.08, z1 + 0.08, 0.18, '#3B4249')
      f.glass(...f.span(c, 1.38), z0, z1, 0.22, '#8CA8BC')
    }
  }

  // Cubierta verde clara con lucarna larga central (visible en satelital).
  f.slab(0.04, 0.96, eave + 0.04, eave + 0.16, -19.2, -1.2, '#7EA886')
  f.slab(0.12, 0.88, eave + 0.16, eave + 0.85, -12.5, -7.8, '#4F6A7B')
}

/** Cara interior hacia el patio/casino de sillas rojas (Foto 1 tanda 3). */
export function comunicacionPatio(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, COM_BRICK)
  // Planta baja abierta con galería hacia el patio.
  f.box(0.06, 0.94, 0, 3.25, 0.1, '#262423')
  f.box(0.04, 0.96, 3.25, 3.55, 0.65, '#4A4E52')
  // 12 ventanas cuadradas por piso en niveles 2, 3 y 4 + terraza retranqueada piso 5.
  const cols = 12
  for (let floor = 1; floor <= 3; floor++) {
    const z0 = 0.5 + floor * 3.6 + 1.0
    const z1 = z0 + 1.75
    for (let i = 0; i < cols; i++) {
      const c = 0.06 + (0.88 * i) / (cols - 1)
      f.box(...f.span(c, 1.5), z0 - 0.06, z1 + 0.06, 0.18, '#3B4249')
      f.glass(...f.span(c, 1.32), z0, z1, 0.22, '#92AEBF')
    }
  }
  f.box(0.12, 0.88, eave - 3.0, eave - 0.4, 0.24, COM_BRICK_DARK)
  for (let i = 0; i < 10; i++) {
    const c = 0.14 + (0.72 * i) / 9
    f.box(...f.clampSpan(c, 0.55), eave - 0.6, eave + 0.45, 0.28, COM_BRICK)
  }
}

// ── Clínica Odontológica (Av. Ejército Libertador 219) ───────────────────────

/**
 * Frente Paseo Ejército 219: edificio blanco neoclásico de 3 pisos — 3 ventanas
 * con rejas negras + acceso vidriado con placa a la derecha, 4 arcos de medio
 * punto con balcones de fierro en piso 2, 4 ventanas molduradas en piso 3 y
 * balaustrada superior con volumen ático retranqueado (Fotos 7 y 8 tanda 3).
 */
export function clinicaOdontologicaEjercito(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave - 1.4, 0.14, WHITE)
  // Ático claro retranqueado arriba.
  f.slab(0.02, 0.98, eave - 1.4, eave, -1.6, -0.35, CREAM)
  // Molduras horizontales, cornisa denticulada y balaustrada.
  f.box(0, 1, 3.65, 3.95, 0.28, WHITE)
  f.box(0, 1, eave - 2.35, eave - 1.95, 0.42, WHITE)
  f.box(0, 1, eave - 1.95, eave - 1.35, 0.34, CREAM)

  const bays = [0.14, 0.38, 0.62, 0.86]
  for (const [idx, c] of bays.entries()) {
    if (idx < 3) {
      f.box(...f.span(c, 1.85), 1.05, 3.1, 0.18, CREAM)
      f.glass(...f.span(c, 1.65), 1.12, 3.0, 0.22, '#6A7D8C')
      railing(f, ...f.span(c, 1.68), 1.12, 3.0, 0.26, IRON)
    } else {
      // Acceso moderno vidriado a la derecha + placa negra Clínica Odontológica.
      f.box(...f.span(c, 2.7), 0, 3.25, 0.22, CREAM)
      f.glass(...f.span(c, 2.35), 0.05, 3.05, 0.25, '#9AB2C0')
      udpPlaque(f, c - 0.125, 1.95, 2.85, 0.3, 0.85)
    }
    // Piso 2: ventana en arco de medio punto + balcón negro.
    archedWindow(f, c, 1.75, 4.1, 7.25, 0.22, '#86A5BC', WHITE)
    const [l, r] = f.span(c, 1.95)
    railing(f, l, r, 4.05, 4.95, 0.4, IRON)
    // Piso 3: ventana rectangular moldurada.
    f.box(...f.span(c, 1.95), 8.2, 10.65, 0.2, CREAM)
    f.glass(...f.span(c, 1.55), 8.35, 10.5, 0.24, '#7E9BB0')
  }

  // Ático retranqueado con franja acristalada oscura y equipos de clima en azotea.
  f.slab(0.02, 0.98, eave - 1.5, eave - 0.15, -2.2, -0.35, '#4A5560')
  f.slab(0.02, 0.98, eave - 0.35, eave, -2.2, -0.25, '#D8D9DB')
  // Equipos de clima en fila sobre el techo plano de Clínica Odontológica.
  for (let i = 0; i < 5; i++) {
    const s = 0.12 + i * 0.18
    f.slab(s, s + 0.11, eave + 0.05, eave + 0.85, -8.2, -5.2, '#C8CDD0')
  }
}

// ── Casona Ejército 233 (Medicina y Salud — Paseo Ejército) ──────────────────

/**
 * Gran frente patrimonial blanco sobre Paseo Ejército (aérea 360° UDP Virtual):
 * ala sur de 4 arcos con balaustrada, cuerpo central con loggia de columnas,
 * vano intermedio y arco de acceso «233» junto al límite con Clínica Odontológica.
 */
export function casonaE233Ejercito(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, WHITE)
  f.box(0, 1, 0, 0.85, 0.22, CREAM)
  f.box(0, 1, 4.9, 5.25, 0.3, WHITE)
  f.box(0, 1, eave - 0.55, eave, 0.44, WHITE)

  // Tramo izquierdo/sur (s = 0..0.44): 4 arcos abajo + 4 ventanas con balaustrada arriba.
  for (let i = 0; i < 4; i++) {
    const c = 0.065 + i * 0.112
    archedWindow(f, c, 1.75, 1.5, 4.4, 0.22, '#7D98AD', WHITE)
    f.box(...f.span(c, 1.85), 5.3, 5.95, 0.34, WHITE)
    f.box(...f.span(c, 1.75), 6.0, 9.25, 0.2, CREAM)
    f.glass(...f.span(c, 1.4), 6.1, 9.1, 0.24, '#7E9AB0')
  }

  // Tramo central (s = 0.46..0.68): loggia de columnas en piso 2 sobre triple arco.
  archedWindow(f, 0.57, 2.8, 1.45, 4.45, 0.22, '#8CA7BC', WHITE)
  f.box(0.49, 0.65, 5.3, 9.5, 0.1, '#D8D4CC')
  f.glass(0.51, 0.63, 6.2, 8.9, 0.14, '#7894AA')
  f.box(...f.span(0.5, 0.45), 5.3, 9.5, 0.44, WHITE)
  f.box(...f.span(0.64, 0.45), 5.3, 9.5, 0.44, WHITE)
  f.box(0.49, 0.65, 5.3, 6.1, 0.46, WHITE)

  // Vano intermedio con balcón de fierro.
  archedWindow(f, 0.745, 1.5, 1.45, 4.25, 0.22, '#7D98AD', WHITE)
  f.glass(...f.span(0.745, 1.4), 5.5, 9.0, 0.22, '#7E9AB0')
  railing(f, ...f.span(0.745, 1.6), 5.5, 6.25, 0.38, IRON)

  // Arco de acceso principal «233» al extremo norte (junto a Clínica Odontológica).
  archedWindow(f, 0.89, 2.45, 0.05, 4.55, 0.16, '#2A2522', WHITE)
  udpPlaque(f, 0.96, 1.65, 2.75, 0.3, 0.9)
  archedWindow(f, 0.86, 0.95, 5.65, 8.8, 0.22, '#7D98AD', WHITE)
  archedWindow(f, 0.92, 0.95, 5.65, 8.8, 0.22, '#7D98AD', WHITE)

  // Franja de cubierta metálica gris detrás de la balaustrada.
  f.slab(0.02, 0.98, eave + 0.04, eave + 0.18, -9.8, -0.5, '#ACA89F')
}

// ── Edificio E233 (volumen escalonado + Terraza Techo 6° Piso) ───────────────

/**
 * Edificio interior de Medicina y Salud en Ejército 233:
 * En `STREET_FACADES` se escalona con `tiers` a 12.2 m en sus primeros 18 m
 * desde Casona 233 (rasante del piso de rejilla metálica y patio de sombrillas)
 * y sube a 16.0 m en el bloque posterior del casino. Sobre el nivel 12.2 m se
 * levantan los dos machones de hormigón visto, rampa norte, escalera sur,
 * sombrillas y la gran pérgola blanca acanalada con su vano rectangular sur
 * (verificado en aérea 360° y Google Maps 3D).
 */
export function edificioE233East(f: Face) {
  const deck = 12.2
  const top = 15.85
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, z0, z1, -d1, -d0, color)

  // ── Plataforma de rejilla metálica oscura (a ras de Casona 233) ──
  put(0.02, 0.74, 0.3, 9.0, deck + 0.04, deck + 0.16, '#505860')
  for (let i = 0; i <= 14; i++) {
    const s = 0.03 + (0.7 * i) / 14
    put(s, s + 0.008, 0.4, 8.9, deck + 0.16, deck + 0.21, '#3D444C')
  }
  // Claraboya interior visible bajo la rejilla en el borde este.
  put(0.04, 0.72, 0.5, 1.3, deck + 0.06, deck + 0.28, '#7A96A8')
  railing(f, 0.02, 0.74, deck + 0.16, deck + 1.15, -0.35, '#4A5158')

  // ── Sector norte (detrás de Clínica Odontológica): terraza abierta con 3 sombrillas ──
  put(0.74, 0.98, 0.4, 8.8, deck + 0.02, deck + 0.12, '#CFCBC2')
  for (const [s0, s1, d0, d1] of [
    [0.76, 0.84, 1.8, 4.6],
    [0.86, 0.94, 2.2, 5.0],
    [0.8, 0.88, 5.2, 8.0],
  ]) {
    const sc = (s0 + s1) / 2
    const dc = (d0 + d1) / 2
    put(sc - 0.004, sc + 0.004, dc - 0.12, dc + 0.12, deck + 0.12, deck + 2.15, '#555C63')
    put(s0, s1, d0, d1, deck + 2.15, deck + 2.32, '#EAE5DA')
  }

  // ── Extremo sur (izquierda): caja de escalera y antepecho lateral de hormigón ──
  put(0.01, 0.11, 1.0, 10.2, deck + 0.1, deck + 3.2, CONCRETE)
  put(0.02, 0.1, 10.2, 17.8, deck + 0.1, top, '#C4BEB4')

  // ── Extremo norte (derecha): rampa ascendente de hormigón hacia nivel casino ──
  const rampSteps = 10
  for (let i = 0; i < rampSteps; i++) {
    const s0 = 0.68 + (0.28 * i) / rampSteps
    const s1 = 0.68 + (0.28 * (i + 1)) / rampSteps
    const h = deck + 0.25 + ((top - deck - 0.35) * (i + 1)) / rampSteps
    put(s0, s1, 11.2, 15.8, deck + 0.1, h, '#C9C3B8')
    put(s0, s1, 10.9, 11.2, deck + 0.1, h + 0.75, '#585F66')
  }

  // ── Patio cubierto del 6° piso: dos machones inclinados de hormigón + sombrillas ──
  put(0.11, 0.74, 9.0, 17.8, deck + 0.04, deck + 0.12, '#D7D2C8')
  // Dos grandes machones de hormigón visto que sostienen la pérgola.
  put(0.24, 0.33, 10.0, 14.2, deck + 0.12, top, CONCRETE)
  put(0.53, 0.62, 10.0, 14.2, deck + 0.12, top, CONCRETE)
  // Dos sombrillas beige del casino entre los machones.
  for (const [s0, s1] of [
    [0.35, 0.43],
    [0.44, 0.52],
  ]) {
    const sc = (s0 + s1) / 2
    put(sc - 0.004, sc + 0.004, 11.9, 12.15, deck + 0.12, deck + 2.25, '#5B6268')
    put(s0, s1, 10.6, 13.4, deck + 2.25, deck + 2.42, '#DDD2BE')
  }
  // Fachada acristalada del casino al fondo de la terraza (d ≈ 17.5 m).
  put(0.14, 0.72, 17.4, 18.1, deck + 0.15, top - 0.1, '#B8B3AA')
  f.pane(0.18, 0.68, deck + 0.45, top - 0.35, -17.45, -17.25, '#7A98AC')

  // ── Gran pérgola metálica blanca acanalada con su vano rectangular sur ──
  // Dividida en 4 paños alrededor de la abertura s = 0.08..0.18, d = 11.0..15.0.
  const pergolaColor = '#EAEEF0'
  put(0.02, 0.08, 8.6, 18.0, top, top + 0.38, pergolaColor)
  put(0.18, 0.98, 8.6, 18.0, top, top + 0.38, pergolaColor)
  put(0.08, 0.18, 8.6, 11.0, top, top + 0.38, pergolaColor)
  put(0.08, 0.18, 15.0, 18.0, top, top + 0.38, pergolaColor)
  // Vigas estructurales oscuras bajo la pérgola.
  put(0.02, 0.98, 8.6, 9.0, top - 0.18, top, '#4B525A')
  put(0.02, 0.98, 17.6, 18.0, top - 0.18, top, '#4B525A')
  for (let i = 0; i <= 7; i++) {
    const s = 0.2 + (0.76 * i) / 7
    put(s, s + 0.012, 8.8, 17.8, top - 0.12, top, '#5A626A')
  }

  // ── Equipos de clima sobre la cubierta posterior (nivel 16.0 m) ──
  for (const [s0, s1, d0, d1] of [
    [0.08, 0.18, 20.5, 23.2],
    [0.44, 0.56, 20.0, 23.8],
  ]) {
    put(s0, s1, d0, d1, 16.04, 17.0, '#CFD3D6')
  }
}

// ── Facultad de Medicina · Sede Ejército 141 ─────────────────────────────────

/**
 * Frente Paseo Ejército 141 (aérea + Street View): 5 módulos de ladrillo con
 * paños blancos bajo ventanas, portal central «141» con puerta de madera, 5
 * buhardillas triangulares incrustadas en la mansarda café (`facade.ts`) y la
 * gran lucarna piramidal blanca apoyada sobre la cubierta roja.
 */
export function medicina141Ejercito(f: Face) {
  const { step, eave } = f
  f.box(0, 1, 0, eave, 0.14, MED_BRICK)
  f.box(0, 1, 0, 0.55, 0.22, WHITE)
  f.box(0, 1, eave - 0.55, eave, 0.46, WHITE)
  f.box(0, 1, eave - 0.18, eave + 0.08, 0.56, WHITE)

  // Portal central (módulo 3 de 5): puerta doble de madera, letrero blanco y ventanal piso 2.
  f.box(0.37, 0.57, 0, eave - 0.55, 0.16, WHITE)
  f.box(0.4, 0.54, 0, 3.05, 0.2, WOOD)
  f.box(0.375, 0.565, 3.15, 4.75, 0.28, WHITE)
  f.box(0.41, 0.53, 4.1, 4.24, 0.31, '#5A554E')
  f.box(0.42, 0.52, 3.72, 3.86, 0.31, '#5A554E')
  f.glass(0.38, 0.56, 4.9, eave - 0.68, 0.22, '#627B86')
  udpPlaque(f, 0.615, 1.5, 2.65, 0.28, 0.88)

  // 4 módulos laterales (2 izquierda, 2 derecha) con paños blancos cuadrados y ventanas.
  for (const [a, b] of [
    [0.05, 0.18],
    [0.21, 0.34],
    [0.64, 0.77],
    [0.81, 0.94],
  ]) {
    f.box(a, b, 0.55, 2.05, 0.26, WHITE)
    f.glass(a, b, 2.05, 3.75, 0.2, '#4F6470')
    f.box(a, b, 3.8, 5.35, 0.26, WHITE)
    f.glass(a, b, 5.35, eave - 0.68, 0.2, '#6A838E')
  }

  // 5 buhardillas de techo triangular a dos aguas incrustadas en la mansarda café.
  for (const c of [0.115, 0.245, 0.47, 0.705, 0.855]) {
    const [a, b] = f.span(c, 2.35)
    const [ga, gb] = f.span(c, 1.85)
    f.slab(a, b, eave + 0.45, eave + 2.05, -1.65, -0.05, '#685548')
    f.slab(ga, gb, eave + 0.6, eave + 1.95, -0.35, 0.04, '#6A8396')
    for (const [k, w] of [
      [0, 2.15],
      [0.35, 1.45],
      [0.7, 0.75],
    ]) {
      const [l, r] = f.span(c, w)
      f.slab(l, r, eave + 2.05 + k, eave + 2.4 + k, -1.55, 0.0, SLATE)
    }
  }

  // Lucarna piramidal blanca y unidades de clima apoyadas directo sobre la cubierta
  // roja (`eave + step + 0.12`, sin flotar en el aire).
  const roofTop = eave + step + 0.1
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, roofTop + z0, roofTop + z1, -d1, -d0, color)
  const pyrSteps: [number, number, number, string][] = [
    [0, 0.55, 0, '#E7EAEB'],
    [0.55, 1.15, 1.4, '#EEF1F2'],
    [1.15, 1.75, 2.8, '#F4F6F7'],
    [1.75, 2.3, 4.1, '#FAFBFB'],
  ]
  for (const [z0, z1, inset, col] of pyrSteps) {
    const sInset = inset / f.length
    put(0.18 + sInset, 0.82 - sInset, 4.8 + inset * 0.7, 16.4 - inset * 0.7, z0, z1, col)
  }
  // Equipos de clima delanteros y traseros sobre la plancha roja.
  put(0.45, 0.74, 3.0, 4.3, 0, 0.65, '#DFE3E6')
  put(0.24, 0.34, 17.6, 19.2, 0, 0.7, '#DFE3E6')
  put(0.46, 0.58, 17.8, 19.4, 0, 0.75, '#DFE3E6')
}
