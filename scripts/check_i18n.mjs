// ─────────────────────────────────────────────────────────────────────────────
// Comprobador de traducciones.
//
// Tres preguntas que a ojo no se responden con 600 claves:
//
//   1. ¿Hay claves en español que faltan en inglés, o al revés? Una clave que
//      falta no se ve: i18next cae al `defaultValue` del componente, que está
//      en español, y la aplicación queda medio traducida sin avisar.
//   2. ¿Hay traducciones que se quedaron en español dentro del bloque inglés?
//      Copiar el bloque y traducir a medias es el fallo más común.
//   3. ¿Coinciden las variables `{{…}}` entre los dos idiomas? Si una falta,
//      la frase sale con un hueco.
//
// Se ejecuta con `node scripts/check_i18n.mjs`. Sale con código 1 si encuentra
// algo, para poder colgarlo de CI. Hoy CI existe pero no lo corre: es a mano.
// ─────────────────────────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuente = readFileSync(path.join(raiz, 'src/shared/lib/i18n.ts'), 'utf8')

/**
 * Extrae y aplana un objeto `const <nombre> = { … }` a claves `a.b.c`.
 *
 * Se lee carácter a carácter en vez de línea a línea porque Prettier parte
 * cadenas largas en dos líneas (`clave:\n  'valor',`) y compacta objetos cortos
 * en una sola (`nav: { map: 'Mapa', … }`), dos formas que un analizador por
 * líneas saltaba en silencio dando falsos "faltan claves".
 */
function clavesDeBloque(nombre) {
  const inicio = fuente.indexOf(`const ${nombre} = {`)
  if (inicio === -1) throw new Error(`No se encontró el bloque ${nombre}`)

  let i = fuente.indexOf('{', inicio)
  const encontradas = new Map()

  const saltarBasura = () => {
    while (i < fuente.length) {
      const c = fuente[i]
      if (/\s/.test(c)) {
        i += 1
      } else if (c === '/' && fuente[i + 1] === '/') {
        while (i < fuente.length && fuente[i] !== '\n') i += 1
      } else if (c === '/' && fuente[i + 1] === '*') {
        i += 2
        while (i < fuente.length && !(fuente[i] === '*' && fuente[i + 1] === '/')) i += 1
        i += 2
      } else {
        break
      }
    }
  }

  const leerCadena = () => {
    const comilla = fuente[i]
    i += 1
    let texto = ''
    while (i < fuente.length) {
      const c = fuente[i]
      if (c === '\\') {
        i += 1
        if (i < fuente.length) {
          texto += fuente[i]
          i += 1
        }
        continue
      }
      if (c === comilla) {
        i += 1
        return texto
      }
      texto += c
      i += 1
    }
    throw new Error(`Cadena sin cerrar en bloque ${nombre}`)
  }

  const leerClave = () => {
    saltarBasura()
    if (fuente[i] === "'" || fuente[i] === '"') return leerCadena()
    const desde = i
    while (i < fuente.length && /[A-Za-z0-9_$]/.test(fuente[i])) i += 1
    if (i === desde) throw new Error(`Clave inesperada en bloque ${nombre} (pos ${i})`)
    return fuente.slice(desde, i)
  }

  const leerObjeto = (ruta) => {
    i += 1 // '{'
    while (i < fuente.length) {
      saltarBasura()
      if (fuente[i] === '}') {
        i += 1
        return
      }
      const clave = leerClave()
      saltarBasura()
      if (fuente[i] !== ':') throw new Error(`Se esperaba ':' tras ${clave} en bloque ${nombre}`)
      i += 1
      saltarBasura()
      const siguienteRuta = [...ruta, clave]
      if (fuente[i] === '{') {
        leerObjeto(siguienteRuta)
      } else if (fuente[i] === "'" || fuente[i] === '"' || fuente[i] === '`') {
        let valor = leerCadena()
        saltarBasura()
        while (fuente[i] === '+') {
          i += 1
          saltarBasura()
          valor += leerCadena()
          saltarBasura()
        }
        encontradas.set(siguienteRuta.join('.'), valor)
      } else {
        throw new Error(`Valor inesperado en ${siguienteRuta.join('.')} del bloque ${nombre}`)
      }
      saltarBasura()
      if (fuente[i] === ',') i += 1
    }
    throw new Error(`Bloque ${nombre} sin cerrar`)
  }

  leerObjeto([])
  return encontradas
}

const es = clavesDeBloque('es')
const en = clavesDeBloque('en')

const faltanEnIngles = [...es.keys()].filter((k) => !en.has(k))
const faltanEnEspanol = [...en.keys()].filter((k) => !es.has(k))

/** Palabras que en inglés no deberían aparecer nunca. */
const DELATORAS =
  /\b(el|la|los|las|de|del|para|con|una|que|tu|tus|sus|está|más|sin|por|desde|hasta|cuando|todos|todas|aquí|avisos|facultad|sala|pines|inicia|sesión|no se|ningún|ninguna)\b/i

const sinTraducir = [...en.entries()].filter(([clave, valor]) => {
  const original = es.get(clave)
  if (!original || !valor) return false
  // Idénticos no siempre es un fallo: "Admin", "OK", "Push" o un emoji se
  // escriben igual en los dos idiomas.
  if (valor === original && valor.length > 12 && DELATORAS.test(valor)) return true
  return valor !== original && DELATORAS.test(valor)
})

const variables = (texto) => (texto.match(/\{\{[a-zA-Z0-9_]+\}\}/g) ?? []).sort().join(',')
const variablesDistintas = [...es.entries()]
  .filter(([clave, valor]) => en.has(clave) && variables(valor) !== variables(en.get(clave)))
  .map(
    ([clave, valor]) =>
      `${clave}\n      es: ${variables(valor) || '(ninguna)'}\n      en: ${variables(en.get(clave)) || '(ninguna)'}`,
  )

let problemas = 0
const seccion = (titulo, lista, formatea = (x) => x) => {
  if (lista.length === 0) return
  problemas += lista.length
  console.log(`\n${titulo} (${lista.length})`)
  for (const item of lista) console.log('  · ' + formatea(item))
}

console.log(`Claves: ${es.size} en español, ${en.size} en inglés.`)
seccion('FALTAN EN INGLÉS', faltanEnIngles)
seccion('FALTAN EN ESPAÑOL', faltanEnEspanol)
seccion('PARECEN SIN TRADUCIR', sinTraducir, ([clave, valor]) => `${clave} → "${valor}"`)
seccion('VARIABLES QUE NO COINCIDEN', variablesDistintas)

if (problemas === 0) console.log('\nTodo cuadra.')
process.exit(problemas === 0 ? 0 : 1)
