import type { ObjetivoGuia } from '@/shared/ui/Guia'

// ─────────────────────────────────────────────────────────────────────────────
// Etapas del tutorial del mapa, derivadas del estado de la práctica.
//
// Cada etapa avanza sola al completar la acción real (buscar, abrir un pin,
// publicar o filtrar), y además `MapTutorialPage` ofrece «Omitir paso» para
// que nadie quede trabado. Es una función pura para probarla sin DOM ni mapa.
// ─────────────────────────────────────────────────────────────────────────────

type T = {
  (clave: string, respaldo: string): string
  (clave: string, respaldo: string, opciones: Record<string, unknown>): string
}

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

/** Lo que el tutorial señala: ids estables de `data-guia`. */
export const GUIA = {
  buscador: 'buscador',
  resultadoFacultad: 'resultado-facultad',
  pinEjemplo: 'pin-ejemplo',
  temporal: 'temporal',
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
      titulo: t('mapTutorial.stageSearchTitle', 'Busca una facultad o calle'),
      texto: t(
        'mapTutorial.stageSearchText',
        'Escribe una dirección (Ejército 441, Vergara 432) o una facultad para ir directo al edificio.',
      ),
    },
    {
      titulo: t('mapTutorial.stagePinTitle', 'Explora un pin del campus'),
      texto: t(
        'mapTutorial.stagePinText',
        'Los reportes son temporales y vencen solos; cuando aportas un lugar fijo, un moderador puede pasarlo a permanente.',
      ),
    },
    {
      titulo: t('mapTutorial.stagePublishTitle', 'Publica en el mapa'),
      texto: t(
        'mapTutorial.stagePublishText',
        'Prueba sin miedo: todo lo que publiques aquí vive solo en esta práctica y no sale en el mapa real.',
      ),
    },
    {
      titulo: t('mapTutorial.stageFilterTitle', 'Filtra y prueba el mapa en 3D'),
      texto: t(
        'mapTutorial.stageFilterText',
        'Con Filtros dejas solo lo que necesitas ver ahora. Abajo también puedes probar 3D y cambiar de Sede de verdad.',
      ),
    },
    {
      titulo: t('mapTutorial.stageDoneTitle', '¡Listo para usar UDP Map!'),
      texto: t(
        'mapTutorial.stageDoneText',
        'Prueba 2D/3D, cambia de Sede o toca los chips de abajo para ubicar Avisos y Ajustes antes de salir.',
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
 * Objetivos del momento, en orden de preferencia: la capa señala el primero
 * que encuentre en el DOM. El resto son respaldo, por ejemplo mientras el mapa
 * todavía vuela hacia la facultad.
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
              encabezado: t('mapTutorial.headResult', 'Elige un edificio para ir ahí'),
              detalle: t(
                'mapTutorial.detailResult',
                'Toca cualquier facultad de la lista: el mapa vuela al edificio y muestra sus pines.',
              ),
              instruccion: t('mapTutorial.tapResult', 'Toca una facultad de la lista', {
                name: nombres.facultad,
              }),
              // La lista ocupa todo el ancho en móvil: sin etiqueta flotante para no tapar filas vecinas.
              puntero: 'oculto',
            },
            {
              selector: sel(GUIA.buscador),
              encabezado: t('mapTutorial.stageSearchTitle', 'Busca una facultad o calle'),
              detalle: t(
                'mapTutorial.detailSearch',
                'Encuentra edificios por nombre, dirección (Ejército 441, Vergara 432) o código de sala.',
              ),
              instruccion: t('mapTutorial.typeSearch', 'Escribe el nombre de una facultad'),
              puntero: 'abajo-derecha',
            },
          ]
        : [
            {
              selector: sel(GUIA.buscador),
              encabezado: t('mapTutorial.stageSearchTitle', 'Busca una facultad o calle'),
              detalle: t(
                'mapTutorial.detailSearch',
                'Encuentra edificios por nombre, dirección (Ejército 441, Vergara 432) o código de sala.',
              ),
              instruccion: t('mapTutorial.tapSearch', 'Toca el buscador'),
              puntero: 'abajo-derecha',
            },
          ]
    case 1:
      return e.pinAbiertoId
        ? [
            {
              selector: sel(GUIA.temporal),
              encabezado: t('mapTutorial.headSheet', 'Temporal hoy, permanente si es fijo'),
              detalle: t(
                'mapTutorial.detailSheet',
                'El recuadro rojo marca «Expira en…»: los reportes vencen solos para mantener el mapa limpio. Si aportas un lugar fijo, un moderador puede pasarlo a permanente.',
              ),
              instruccion: t('mapTutorial.closeSheet', 'Revisa el aviso y ciérralo con X'),
              mirar: true,
              puntero: 'oculto',
              posicionPreferida: 'arriba-movil',
            },
            {
              selector: sel(GUIA.cerrarFicha),
              encabezado: t('mapTutorial.headSheet', 'Temporal hoy, permanente si es fijo'),
              detalle: t(
                'mapTutorial.detailSheet',
                'El recuadro rojo marca «Expira en…»: los reportes vencen solos para mantener el mapa limpio. Si aportas un lugar fijo, un moderador puede pasarlo a permanente.',
              ),
              instruccion: t('mapTutorial.closeSheet', 'Revisa el aviso y ciérralo con X'),
              puntero: 'arriba',
              posicionPreferida: 'arriba-movil',
            },
          ]
        : [
            {
              selector: sel(GUIA.pinEjemplo),
              encabezado: t('mapTutorial.stagePinTitle', 'Explora un pin del campus'),
              detalle: t(
                'mapTutorial.detailPin',
                'Cada ícono muestra algo del momento o un lugar del campus. Abre este reporte temporal para ver qué trae.',
              ),
              instruccion: t('mapTutorial.tapPin', 'Abre «{{name}}»', { name: nombres.pin }),
              puntero: 'arriba',
              // Es un marcador del mapa: si quedó fuera de la vista no se
              // hace scroll (movería el contenedor del mapa), se espera.
              scroll: false,
            },
            {
              selector: sel(GUIA.mapa),
              encabezado: t('mapTutorial.waitMap', 'Volando a la facultad…'),
              detalle: t(
                'mapTutorial.detailWaitMap',
                'En un segundo aparecerán los pines de este campus.',
              ),
              instruccion: t('mapTutorial.waitMap', 'Volando a la facultad…'),
              mirar: true,
              sinAnillo: true,
            },
          ]
    case 2:
      if (e.formularioAbierto) {
        return e.categoriaBorrador
          ? [
              {
                selector: sel(GUIA.enviarPublicacion),
                encabezado: t('mapTutorial.headSubmit', 'Publica tu pin de práctica'),
                detalle: t(
                  'mapTutorial.detailSubmit',
                  'Puedes cambiar el título si quieres. Al tocar Publicar aparecerá al instante en este mapa de práctica.',
                ),
                instruccion: t('mapTutorial.tapPublish', 'Toca «{{name}}»', {
                  name: nombres.publicar,
                }),
                puntero: 'oculto',
              },
            ]
          : [
              {
                selector: sel(GUIA.categoria),
                encabezado: t('mapTutorial.headCategory', 'Elige tipo y categoría'),
                detalle: t(
                  'mapTutorial.detailCategory',
                  'Prueba tocar Lugar, Evento y Reporte arriba: un Lugar queda 30 días y puede pasar a permanente; un Reporte vence solo.',
                ),
                instruccion: t('mapTutorial.chooseCategory', 'Elige «{{name}}» (o cualquiera)', {
                  name: nombres.categoria,
                }),
                puntero: 'oculto',
              },
            ]
      }
      if (e.ubicando) {
        return [
          {
            selector: sel(GUIA.confirmarUbicacion),
            encabezado: t('mapTutorial.headConfirm', 'Mueve el mapa bajo la gota roja'),
            detalle: t(
              'mapTutorial.detailConfirm',
              'Puedes arrastrar el mapa de verdad hasta dejar la gota donde corresponde y luego confirmar.',
            ),
            instruccion: t('mapTutorial.confirmLocation', 'Confirma la ubicación'),
            puntero: 'oculto',
          },
        ]
      }
      return [
        {
          selector: sel(GUIA.publicar),
          encabezado: t('mapTutorial.headPlus', 'Aporta un dato con el botón +'),
          detalle: t(
            'mapTutorial.detailPlus',
            'Prueba sin miedo: todo lo que publiques aquí vive solo en esta práctica y no sale en el mapa real.',
          ),
          instruccion: t('mapTutorial.tapPlus', 'Toca + en la barra inferior'),
          puntero: 'arriba',
        },
      ]
    case 3:
      if (e.filtrosAbiertos) {
        return e.filtroCategoria
          ? [
              {
                selector: sel(GUIA.cerrarFiltros),
                encabezado: t('mapTutorial.headCloseFilters', 'Mapa despejado por categoría'),
                detalle: t(
                  'mapTutorial.detailCloseFilters',
                  'Solo quedaron visibles los pines que elegiste. Cierra el panel y prueba 3D o Sede abajo si quieres.',
                ),
                instruccion: t('mapTutorial.closeFilters', 'Cierra con X'),
                puntero: 'derecha',
              },
            ]
          : [
              {
                selector: sel(GUIA.filtroCategoria),
                encabezado: t('mapTutorial.headFilterPick', 'Deja solo lo que buscas'),
                detalle: t(
                  'mapTutorial.detailFilterPick',
                  'Útil cuando necesitas encontrar rápido una sala libre, comida o un objeto perdido sin ruido en pantalla.',
                ),
                instruccion: t('mapTutorial.tapFilter', 'Elige «{{name}}»', {
                  name: nombres.categoria,
                }),
                puntero: 'derecha',
              },
            ]
      }
      return [
        {
          selector: sel(GUIA.filtros),
          encabezado: t('mapTutorial.stageFilterTitle', 'Filtra y prueba el mapa en 3D'),
          detalle: t(
            'mapTutorial.detailFilters',
            'Abre Filtros para despejar el mapa. Además puedes probar 2D/3D y Sede abajo: aquí funcionan de verdad.',
          ),
          instruccion: t('mapTutorial.tapFilters', 'Abre «{{name}}»', { name: nombres.filtros }),
          puntero: 'abajo',
        },
      ]
    default:
      return [
        {
          selector: sel(GUIA.pinNuevo),
          encabezado: t('mapTutorial.stageDoneTitle', '¡Listo para usar UDP Map!'),
          detalle: t(
            'mapTutorial.detailDone',
            'Prueba 2D/3D, cambia de Sede o toca los chips de abajo para ubicar Avisos y Ajustes antes de salir.',
          ),
          instruccion: t('mapTutorial.lookNewPin', '¡Listo para usar UDP Map!'),
          mirar: true,
          sinAnillo: true,
          scroll: false,
        },
        {
          selector: sel(GUIA.mapa),
          encabezado: t('mapTutorial.stageDoneTitle', '¡Listo para usar UDP Map!'),
          detalle: t(
            'mapTutorial.detailDone',
            'Prueba 2D/3D, cambia de Sede o toca los chips de abajo para ubicar Avisos y Ajustes antes de salir.',
          ),
          instruccion: t('mapTutorial.lookMap', '¡Listo para usar UDP Map!'),
          mirar: true,
          sinAnillo: true,
        },
      ]
  }
}
