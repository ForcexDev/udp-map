import type { ButtonHTMLAttributes, Ref } from 'react'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'secondary' | 'subtle' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg' | 'pill'

// Clases literales: Tailwind 4 solo genera las que ve escritas.
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark disabled:opacity-60',
  secondary: 'border border-warm bg-card text-stone-800 hover:bg-subtle dark:text-stone-100',
  subtle:
    'bg-subtle text-stone-800 hover:brightness-95 dark:text-stone-100 dark:hover:brightness-125',
  ghost: 'bg-transparent text-stone-700 hover:bg-subtle dark:text-stone-300',
  danger: 'bg-red-600 text-white hover:bg-red-700',
}

// Tres alturas para toda la app: antes convivían de h-7 a h-11 sin criterio.
const sizes: Record<Size, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2 rounded-2xl px-5 text-[15px]',
  // La acción de 40 px de las hojas y paneles: texto pequeño y radio 2xl.
  pill: 'h-10 gap-1.5 rounded-2xl px-4 text-xs',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`ui-press inline-flex shrink-0 cursor-pointer items-center justify-center font-semibold disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
}

type IconVariant = 'ghost' | 'muted' | 'subtle' | 'solid' | 'glass'
type IconSize = 'sm' | 'md' | 'lg'
type IconShape = 'round' | 'square'

const iconVariants: Record<IconVariant, string> = {
  ghost: 'text-stone-600 hover:bg-subtle dark:text-stone-300',
  // Cerrar y descartar secundarios: el icono queda apagado hasta el hover.
  muted:
    'text-stone-500 hover:bg-subtle hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200',
  subtle:
    'bg-subtle text-stone-700 hover:brightness-95 dark:text-stone-200 dark:hover:brightness-125',
  solid: 'bg-brand text-white hover:bg-brand-dark',
  glass: 'glass-hud premium-shadow text-stone-700 dark:text-stone-200',
}

// 44 px es el mínimo táctil recomendado; sm queda para barras densas.
const iconSizes: Record<IconSize, string> = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-11 w-11',
}

// Las cabeceras de hoja usan el cuadrado redondeado; el círculo, los controles flotantes.
// El radio va aquí y no en className: entre dos utilidades de radio gana el orden
// del CSS generado, no el de la cadena.
const iconShapes: Record<IconShape, string> = {
  round: 'rounded-full',
  square: 'rounded-xl',
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  /** Obligatorio: un botón solo con icono no tiene otro nombre accesible. */
  'aria-label': string
  variant?: IconVariant
  size?: IconSize
  shape?: IconShape
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  variant = 'ghost',
  size = 'md',
  shape = 'round',
  className = '',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`ui-press inline-flex shrink-0 cursor-pointer items-center justify-center disabled:cursor-not-allowed disabled:opacity-50 ${iconShapes[shape]} ${iconSizes[size]} ${iconVariants[variant]} ${className}`}
      {...props}
    />
  )
}
