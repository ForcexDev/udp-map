import type { LabelHTMLAttributes } from 'react'

const VARIANTES = {
  /** Encabezado de bloque en el panel de administración. */
  admin: 'mb-2.5 text-[11px] font-black uppercase tracking-widest text-neutral-400',
  /** Rótulo de un campo de formulario del panel. */
  field: 'mb-1.5 block text-[11px] font-black uppercase tracking-wider text-neutral-400',
  /** Título de sección del menú lateral. */
  menu: 'text-xs font-bold text-stone-900 dark:text-stone-200 uppercase tracking-wider',
  /** Grupo de opciones dentro de los filtros. */
  filter: 'mb-2 text-xs font-semibold text-stone-500 dark:text-stone-400',
}

interface SectionLabelProps extends LabelHTMLAttributes<HTMLElement> {
  variant: keyof typeof VARIANTES
  as?: 'h2' | 'h4' | 'p' | 'span' | 'label'
}

export function SectionLabel({
  variant,
  as: Etiqueta = 'span',
  className = '',
  ...props
}: SectionLabelProps) {
  return <Etiqueta className={`${VARIANTES[variant]} ${className}`.trim()} {...props} />
}
