import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import '@/shared/lib/i18n'
import { Guia } from './Guia'

// jsdom no maqueta: cada elemento mide 0×0 y la capa lo trataría como
// ausente. Se le da una caja al objetivo.
function conCaja(el: HTMLElement, caja: { top: number; left: number; w: number; h: number }) {
  el.getBoundingClientRect = () =>
    ({
      top: caja.top,
      left: caja.left,
      width: caja.w,
      height: caja.h,
      bottom: caja.top + caja.h,
      right: caja.left + caja.w,
      x: caja.left,
      y: caja.top,
      toJSON: () => ({}),
    }) as DOMRect
}

async function frames(n = 3) {
  for (let i = 0; i < n; i += 1) {
    await act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))))
  }
}

function Escena({
  instruccion = 'Toca el botón',
  onSaltar,
}: {
  instruccion?: string
  onSaltar?: () => void
}) {
  return (
    <>
      <button data-guia="objetivo">Objetivo</button>
      <Guia
        indice={0}
        total={3}
        titulo="Etapa"
        texto="Explicación de la etapa"
        objetivos={[
          { selector: '[data-guia="no-existe"]', instruccion: 'Nunca' },
          { selector: '[data-guia="objetivo"]', instruccion },
        ]}
        onSalir={() => {}}
        onSaltar={onSaltar}
      />
    </>
  )
}

describe('Guia', () => {
  afterEach(() => document.querySelectorAll('[data-guia-real]').forEach((n) => n.remove()))

  it('señala el primer objetivo visible sin oscurecer ni bloquear el resto', async () => {
    const { rerender } = render(<Escena />)
    conCaja(screen.getByText('Objetivo'), { top: 300, left: 100, w: 80, h: 40 })
    rerender(<Escena />)
    await frames()

    const hueco = document.querySelector<HTMLElement>('[data-guia-hueco]')
    expect(hueco).not.toBeNull()
    // 6 px de aire alrededor del anillo.
    expect(hueco!.style.top).toBe('294px')
    expect(hueco!.style.width).toBe('92px')
    expect(hueco!.style.pointerEvents).toBe('none')
    expect(document.querySelector('[data-guia-bloqueo]')).toBeNull()
    expect(document.querySelector('[data-guia-instruccion]')).toHaveTextContent('Toca el botón')
    expect(document.querySelector('[data-guia-puntero]')).toHaveTextContent('Toca aquí')
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('permite omitir el paso actual cuando se entrega onSaltar', async () => {
    const onSaltar = vi.fn()
    render(<Escena onSaltar={onSaltar} />)
    await frames()

    const btn = document.querySelector<HTMLButtonElement>('[data-guia-saltar]')
    expect(btn).not.toBeNull()
    fireEvent.click(btn!)
    expect(onSaltar).toHaveBeenCalledTimes(1)
  })

  it('sin objetivo deja la tarjeta abajo sin bloquear la pantalla', async () => {
    render(
      <Guia
        indice={0}
        total={2}
        titulo="T"
        texto="X"
        objetivos={[{ selector: '[data-guia="nada"]', instruccion: 'Espera' }]}
        onSalir={() => {}}
      />,
    )
    await frames()
    expect(document.querySelector('[data-guia-hueco]')).toBeNull()
    expect(document.querySelector('[data-guia-bloqueo]')).toBeNull()
    expect(document.querySelector('[data-guia-tarjeta]')).toHaveAttribute('data-posicion', 'abajo')
  })

  it('se oculta mientras hay un overlay real', async () => {
    const real = document.createElement('div')
    real.setAttribute('data-guia-real', '')
    document.body.appendChild(real)
    render(<Escena />)
    await frames()
    expect(document.querySelector('[data-guia-tarjeta]')).toBeNull()

    real.remove()
    await frames()
    expect(document.querySelector('[data-guia-tarjeta]')).not.toBeNull()
  })

  it('respeta puntero oculto y dirección explícita', async () => {
    const { rerender } = render(
      <>
        <button data-guia="btn">Botón</button>
        <Guia
          indice={0}
          total={2}
          titulo="T"
          texto="X"
          objetivos={[{ selector: '[data-guia="btn"]', instruccion: 'Toca', puntero: 'oculto' }]}
          onSalir={() => {}}
        />
      </>,
    )
    conCaja(screen.getByText('Botón'), { top: 300, left: 40, w: 100, h: 40 })
    rerender(
      <>
        <button data-guia="btn">Botón</button>
        <Guia
          indice={0}
          total={2}
          titulo="T"
          texto="X"
          objetivos={[{ selector: '[data-guia="btn"]', instruccion: 'Toca', puntero: 'oculto' }]}
          onSalir={() => {}}
        />
      </>,
    )
    await frames()
    expect(document.querySelector('[data-guia-puntero]')).toBeNull()

    rerender(
      <>
        <button data-guia="btn">Botón</button>
        <Guia
          indice={0}
          total={2}
          titulo="T"
          texto="X"
          objetivos={[{ selector: '[data-guia="btn"]', instruccion: 'Toca', puntero: 'derecha' }]}
          onSalir={() => {}}
        />
      </>,
    )
    await frames()
    expect(document.querySelector('[data-guia-puntero]')).toHaveAttribute('data-lado', 'derecha')
  })

  it('permite etiquetaPuntero propia incluso en objetivos de solo lectura', async () => {
    const { rerender } = render(
      <>
        <span data-guia="exp">Expira en 3 h</span>
        <Guia
          indice={0}
          total={2}
          titulo="T"
          texto="X"
          objetivos={[
            {
              selector: '[data-guia="exp"]',
              instruccion: 'Mira',
              mirar: true,
              etiquetaPuntero: 'Temporal',
              puntero: 'abajo',
            },
          ]}
          onSalir={() => {}}
        />
      </>,
    )
    conCaja(screen.getByText('Expira en 3 h'), { top: 320, left: 100, w: 90, h: 22 })
    rerender(
      <>
        <span data-guia="exp">Expira en 3 h</span>
        <Guia
          indice={0}
          total={2}
          titulo="T"
          texto="X"
          objetivos={[
            {
              selector: '[data-guia="exp"]',
              instruccion: 'Mira',
              mirar: true,
              etiquetaPuntero: 'Temporal',
              puntero: 'abajo',
            },
          ]}
          onSalir={() => {}}
        />
      </>,
    )
    await frames()
    expect(document.querySelector('[data-guia-puntero]')).toHaveTextContent('Temporal')
  })
})
