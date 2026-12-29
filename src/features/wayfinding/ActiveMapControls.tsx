import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Compass, Crosshair, Layers, Maximize2, Volume2, VolumeX } from 'lucide-react'
import { floorShortName } from '@/features/mapping/areaStyles'

// ─────────────────────────────────────────────────────────────────────────────
// Riel derecho de controles flotantes en modo `active` (`ActiveMapControls`).
//
// Todos los controles comparten el mínimo táctil 44×44 px (`h-11 min-w-11`),
// `glass-hud`, `border-warm` y `premium-shadow`:
// 1. Alternar `2D` / `3D` en vivo sin cortar la navegación.
// 2. Voz `speechSynthesis` ON/OFF.
// 3. Centrar (cuando el usuario soltó la cámara) o Vista general de la ruta.
// 4. Piso actual con selector rápido desplegable si el recorrido es multipiso.
// 5. Brújula para reorientar al norte si el mapa está rotado.
// ─────────────────────────────────────────────────────────────────────────────

export interface ActiveMapControlsProps {
  viewMode: '2d' | '3d'
  voiceEnabled: boolean
  followCamera: boolean
  activeFloor: number | null
  availableFloors: { level: number; label: string | null }[]
  bearing: number
  /** Desplazamiento superior dinámico en móvil medido desde `ActiveManeuverBanner`. */
  mobileTopOffset?: number
  onToggleViewMode: () => void
  onToggleVoice: () => void
  onRecenter: () => void
  onOverview: () => void
  onSelectFloor: (level: number) => void
  onResetNorth: () => void
}

export function ActiveMapControls({
  viewMode,
  voiceEnabled,
  followCamera,
  activeFloor,
  availableFloors,
  bearing,
  mobileTopOffset,
  onToggleViewMode,
  onToggleVoice,
  onRecenter,
  onOverview,
  onSelectFloor,
  onResetNorth,
}: ActiveMapControlsProps) {
  const { t } = useTranslation()
  const [floorMenuOpen, setFloorMenuOpen] = useState(false)

  const baseBtn =
    'nav-surface ui-press pointer-events-auto flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full shadow-[0_6px_20px_rgba(25,26,32,0.12)] transition-colors hover:bg-[var(--nav-wash)]'

  const currentFloorToken =
    activeFloor !== null
      ? activeFloor < 0
        ? `S${Math.abs(activeFloor)}`
        : `P${activeFloor}`
      : 'P1'

  return (
    <div
      style={
        mobileTopOffset !== undefined
          ? ({ '--nav-controls-top': `${mobileTopOffset}px` } as React.CSSProperties)
          : undefined
      }
      className="pointer-events-none absolute right-3 top-[var(--nav-controls-top,calc(154px+env(safe-area-inset-top)))] z-30 flex flex-col items-end gap-2 sm:right-5 sm:top-4"
    >
      {/* 1. Alternar 2D / 3D */}
      <button
        type="button"
        onClick={onToggleViewMode}
        aria-label={
          viewMode === '3d'
            ? t('wayfinder.switchTo2d', 'Cambiar a vista 2D')
            : t('wayfinder.switchTo3d', 'Cambiar a vista 3D')
        }
        className={`${baseBtn} px-2.5 text-xs font-extrabold tabular-nums`}
      >
        {viewMode === '3d' ? '2D' : '3D'}
      </button>

      {/* 2. Voz ON / OFF */}
      <button
        type="button"
        onClick={onToggleVoice}
        aria-pressed={voiceEnabled}
        aria-label={t('wayfinder.indoor.voice', 'Leer los pasos en voz alta')}
        className={`${baseBtn} ${
          voiceEnabled
            ? '!border-stone-900 !bg-stone-900 !text-[#FAF8F5] dark:!border-stone-100 dark:!bg-stone-100 dark:!text-stone-950'
            : ''
        }`}
      >
        {voiceEnabled ? (
          <Volume2 size={18} strokeWidth={2.2} aria-hidden="true" />
        ) : (
          <VolumeX size={18} strokeWidth={2.2} aria-hidden="true" />
        )}
      </button>

      {/* 3. Centrar (si soltó cámara) o Vista general */}
      {!followCamera ? (
        <button
          type="button"
          onClick={onRecenter}
          className="nav-btn-primary pointer-events-auto flex h-11 cursor-pointer items-center gap-1.5 px-4 text-xs shadow-[0_6px_20px_rgba(25,26,32,0.18)]"
        >
          <Crosshair size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>{t('wayfinder.recenter', 'Centrar')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onOverview}
          aria-label={t('wayfinder.overview', 'Vista general de la ruta')}
          className={baseBtn}
        >
          <Maximize2 size={17} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}

      {/* 4. Piso actual (solo si hay >= 2 plantas disponibles en la facultad actual) */}
      {availableFloors.length >= 2 && (
        <div className="pointer-events-auto relative flex items-center">
          {floorMenuOpen && (
            <div
              role="menu"
              aria-label={t('wayfinder.floorQuickMenu', 'Cambiar planta')}
              className="nav-card mr-2 flex flex-col gap-0.5 rounded-2xl p-1 shadow-[0_10px_28px_rgba(25,26,32,0.16)] animate-fade-in"
            >
              {availableFloors.map((f) => {
                const isAct = f.level === activeFloor
                return (
                  <button
                    key={f.level}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isAct}
                    onClick={() => {
                      onSelectFloor(f.level)
                      setFloorMenuOpen(false)
                    }}
                    className={`flex h-8 min-w-10 cursor-pointer items-center justify-center rounded-xl px-2 text-xs font-semibold tabular-nums transition-colors ${
                      isAct
                        ? 'bg-[var(--nav-red-solid)] text-white'
                        : 'text-[var(--nav-ink)] hover:bg-[var(--nav-wash)]'
                    }`}
                  >
                    {f.label ? f.label.slice(0, 4) : floorShortName(f.level)}
                  </button>
                )
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setFloorMenuOpen((v) => !v)}
            aria-expanded={floorMenuOpen}
            aria-label={t('wayfinder.floorQuickMenu', 'Cambiar planta')}
            className={`${baseBtn} gap-1 px-2.5 text-xs font-extrabold tabular-nums`}
          >
            <Layers size={14} strokeWidth={2.2} aria-hidden="true" className="text-brand" />
            <span>{currentFloorToken}</span>
          </button>
        </div>
      )}

      {/* 5. Brújula (solo si el mapa está rotado) */}
      {Math.abs(bearing) > 1 && (
        <button
          type="button"
          onClick={onResetNorth}
          aria-label={t('map.resetNorth', 'Restaurar orientación al Norte')}
          className={baseBtn}
        >
          <Compass
            size={18}
            strokeWidth={2.2}
            aria-hidden="true"
            style={{ transform: `rotate(${-bearing}deg)` }}
          />
        </button>
      )}
    </div>
  )
}
