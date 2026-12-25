import type { ObjetivoGuia } from '@/shared/ui/Guia'

// ─────────────────────────────────────────────────────────────────────────────
// Etapas del tutorial del mapa, derivadas del estado de la práctica.
//
// No hay botón «Siguiente»: la etapa sale de lo que la persona ya hizo (buscó
// la facultad, abrió un pin, publicó…). Así no se puede saltar un paso ni
// quedar desfasado si cierra una hoja con Escape: al cambiar el estado, la
// etapa y el objetivo se recalculan solos.
//
// Es una función pura a propósito: se prueba sin DOM ni mapa.
// ─────────────────────────────────────────────────────────────────────────────

type T = (clave: string, respaldo: string, opciones?: Record<string, unknown>) => string

export interface EstadoPractica {
  buscadorAbierto: boolean
  facultadEncontrada: boolean
  pinAbiertoId: string | null
  pinVisto: boolean
  ubicando: boolean
  formularioAbierto: boolean
  categoriaBorrador: string | null
  publicado: boolean
  filtrosAbiertos: boolean
  filtroCategoria: string | null
}

export const ESTADO_INICIAL: EstadoPractica = {
  buscadorAbierto: false,
  facultadEncontrada: false,
  pinAbiertoId: null,
  pinVisto: false,
  ubicando: false,
  formularioAbierto: false,
  categoriaBorrador: null,
  publicado: false,
  filtrosAbiertos: false,
  filtroCategoria: null,
}

/** Lo que el tutorial destaca: ids estables de `data-guia`. */
export const GUIA = {
  buscador: 'buscador',
  resultadoFacultad: 'resultado-facultad',
  pinEjemplo: 'pin-ejemplo',
  cerrarFicha: 'cerrar-ficha',
  ficha: 'ficha',
  publicar: 'publicar',
  confirmarUbicacion: 'confirmar-ubicacion',
  categoria: 'categoria-borrador',
  enviarPublicacion: 'enviar-publicacion',
  filtros: 'filtros',
  filtroCategoria: 'filtro-categoria',
  cerrarFiltros: 'cerrar-filtros',
  pinNuevo: 'pin-nuevo',
  mapa: 'mapa',
  avisos: 'avisos',
  menu: 'menu',
  sede: 'sede',
  vista: 'vista',
} as const

export const sel = (id: string) => `[data-guia="${id}"]`

export interface Etapa {
  titulo: string
  texto: string
}

export function etapas(t: T): Etapa[] {
  return [
    {
      titulo: t('mapTutorial.stageSearchTitle', 'Busca un lugar'),
      texto: t(
        'mapTutorial.stageSearchText',
        'Encuentra facultades, calles (Ejército 441, Vergara 432) o salas por código (E441.1.S101).',
      ),
    },
    {
      titulo: t('mapTutorial.stagePinTitle', 'Explora un pin'),
      texto: t(
        'mapTutorial.stagePinText',
        'Aquí ves qué es, piso, fotos, comentarios, cuándo vence y «Cómo llegar» (a pie o sin escaleras).',
      ),
    },
    {
      titulo: t('mapTutorial.stagePublishTitle', 'Publica en el mapa'),
      texto: t(
        'mapTutorial.stagePublishText',
        'Lugar (30 días hasta verificarse), Evento (agenda y RSVP) o Reporte (vence solo). Aquí es práctica: no se publica nada real.',
      ),
    },
    {
      titulo: t('mapTutorial.stageFilterTitle', 'Filtra el mapa'),
      texto: t(
        'mapTutorial.stageFilterText',
        'Deja visible solo lo que necesitas ahora. Dentro de un edificio también eliges el piso.',
      ),
    },
    {
      titulo: t('mapTutorial.stageDoneTitle', '¡Listo!'),
      texto: t(
        'mapTutorial.stageDoneText',
        'Ya sabes moverte por UDP Map. Puedes probar estos controles abajo o volver al mapa real.',
      ),
    },
  ]
}

/** Índice de la etapa actual (0-based). La última es «Listo». */
export function etapaActual(e: EstadoPractica): number {
  if (!e.facultadEncontrada) return 0
  if (!e.pinVisto || e.pinAbiertoId !== null) return 1
  if (!e.publicado) return 2
  if (!e.filtroCategoria || e.filtrosAbiertos) return 3
  return 4
}

/**
 * Objetivos del momento, en orden de preferencia: la capa destaca el primero
 * que encuentre en el DOM. El resto son respaldo, por ejemplo el mapa entero
 * mientras el marcador todavía va de camino.
 */
export function objetivos(
  e: EstadoPractica,
  t: T,
  nombres: {
    facultad: string
    pin: string
    categoria: string
    /** Rótulos de botones, de las mismas claves que los pintan. */
    confirmar: string
    publicar: string
    filtros: string
  },
): ObjetivoGuia[] {
  switch (etapaActual(e)) {
    case 0:
      return e.buscadorAbierto
        ? [
            {
              selector: sel(GUIA.resultadoFacultad),
              instruccion: t('mapTutorial.tapResult', 'Elige «{{name}}»', {
                name: nombres.facultad,
              }),
              detalle: t(
                'mapTutorial.detailResult',
                'El mapa vuela directo al edificio y muestra sus pines.',
              ),
              puntero: 'derecha',
            },
            {
              selector: sel(GUIA.buscador),
              instruccion: t('mapTutorial.typeSearch', 'Escribe el nombre de una facultad'),
              detalle: t(
                'mapTutorial.detailSearch',
                'Busca por facultad, calle (Ejército 441) o código de sala.',
              ),
              puntero: 'abajo-derecha',
            },
          ]
        : [
            {
              selector: sel(GUIA.buscador),
              instruccion: t('mapTutorial.tapSearch', 'Toca el buscador'),
              detalle: t(
                'mapTutorial.detailSearch',
                'Busca por facultad, calle (Ejército 441) o código de sala.',
              ),
              puntero: 'abajo-derecha',
            },
          ]
    case 1:
      return e.pinAbiertoId
        ? [
            {
              selector: sel(GUIA.cerrarFicha),
              instruccion: t('mapTutorial.closeSheet', 'Cierra la ficha con X'),
              detalle: t(
                'mapTutorial.detailSheet',
                'Aquí ves ubicación, vencimiento, votos y «Cómo llegar».',
              ),
              puntero: 'arriba',
            },
          ]
        : [
            {
              selector: sel(GUIA.pinEjemplo),
              instruccion: t('mapTutorial.tapPin', 'Abre «{{name}}»', { name: nombres.pin }),
              detalle: t(
                'mapTutorial.detailPin',
                'Toca cualquier pin del mapa para ver sus detalles y ruta.',
              ),
              puntero: 'arriba',
              // Es un marcador del mapa: si quedó fuera de la vista no se
              // hace scroll (movería el contenedor del mapa), se espera.
              scroll: false,
            },
            {
              selector: sel(GUIA.mapa),
              instruccion: t('mapTutorial.waitMap', 'Volando a la facultad…'),
              detalle: t(
                'mapTutorial.detailWaitMap',
                'En un segundo aparecerán los pines de este campus.',
              ),
              mirar: true,
              sinOscurecer: true,
            },
          ]
    case 2:
      if (e.formularioAbierto) {
        return e.categoriaBorrador
          ? [
              {
                selector: sel(GUIA.enviarPublicacion),
                instruccion: t('mapTutorial.tapPublish', 'Toca «{{name}}»', {
                  name: nombres.publicar,
                }),
                detalle: t(
                  'mapTutorial.detailSubmit',
                  'Tu pin aparecerá al instante en el mapa de práctica.',
                ),
                puntero: 'oculto',
              },
            ]
          : [
              {
                selector: sel(GUIA.categoria),
                instruccion: t('mapTutorial.chooseCategory', 'Elige «{{name}}»', {
                  name: nombres.categoria,
                }),
                detalle: t(
                  'mapTutorial.detailCategory',
                  'Arriba cambias entre Lugar (30 días), Evento (agenda) y Reporte (temporal).',
                ),
                puntero: 'oculto',
              },
            ]
      }
      if (e.ubicando) {
        return [
          {
            selector: sel(GUIA.confirmarUbicacion),
            instruccion: t('mapTutorial.confirmLocation', 'Confirma la ubicación'),
            detalle: t(
              'mapTutorial.detailConfirm',
              'La gota roja fija el punto exacto; en el mapa real la ajustas arrastrando.',
            ),
            puntero: 'oculto',
          },
        ]
      }
      return [
        {
          selector: sel(GUIA.publicar),
          instruccion: t('mapTutorial.tapPlus', 'Toca + para probar'),
          detalle: t(
            'mapTutorial.detailPlus',
            'Es solo práctica: nada de esto se publica en el mapa real.',
          ),
          puntero: 'arriba',
        },
      ]
    case 3:
      if (e.filtrosAbiertos) {
        return e.filtroCategoria
          ? [
              {
                selector: sel(GUIA.cerrarFiltros),
                instruccion: t('mapTutorial.closeFilters', 'Cierra con X'),
                detalle: t(
                  'mapTutorial.detailCloseFilters',
                  'Solo quedaron visibles los pines de esa categoría.',
                ),
                puntero: 'derecha',
              },
            ]
          : [
              {
                selector: sel(GUIA.filtroCategoria),
                instruccion: t('mapTutorial.tapFilter', 'Elige «{{name}}»', {
                  name: nombres.categoria,
                }),
                detalle: t(
                  'mapTutorial.detailFilterPick',
                  'Oculta el resto de categorías para despejar el mapa.',
                ),
                puntero: 'derecha',
              },
            ]
      }
      return [
        {
          selector: sel(GUIA.filtros),
          instruccion: t('mapTutorial.tapFilters', 'Abre «{{name}}»', { name: nombres.filtros }),
          detalle: t(
            'mapTutorial.detailFilters',
            'Deja a la vista solo lo que buscas ahora en el campus.',
          ),
          puntero: 'abajo',
        },
      ]
    default:
      return [
        {
          selector: sel(GUIA.pinNuevo),
          instruccion: t('mapTutorial.lookNewPin', '¡Ya dominas UDP Map!'),
          detalle: t(
            'mapTutorial.detailDone',
            'Solo quedó tu filtro. Explora abajo otros controles o vuelve al mapa real.',
          ),
          mirar: true,
          sinOscurecer: true,
          scroll: false,
        },
        {
          selector: sel(GUIA.mapa),
          instruccion: t('mapTutorial.lookMap', '¡Ya dominas UDP Map!'),
          detalle: t(
            'mapTutorial.detailDone',
            'Solo quedó tu filtro. Explora abajo otros controles o vuelve al mapa real.',
          ),
          mirar: true,
          sinOscurecer: true,
        },
      ]
  }
}
