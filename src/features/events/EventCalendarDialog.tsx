import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import type { Pin } from '@/shared/types/database'
import { eventTouchesDay } from '@/shared/utils/eventState'
import './events.css'

interface EventCalendarDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  events: Pin[]
  selectedDay: Date | null
  onSelectDay: (day: Date) => void
}

const WEEKDAYS_ES = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
const WEEKDAYS_EN = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

/**
 * El calendario dejó de ser la vista principal de Eventos y pasó a ser lo que
 * de verdad aporta: un salto a una fecha concreta. La agenda responde "qué hay
 * pronto" sin que nadie tenga que mirar un mes vacío.
 */
export function EventCalendarDialog({
  open,
  onOpenChange,
  events,
  selectedDay,
  onSelectDay,
}: EventCalendarDialogProps) {
  const { t, i18n } = useTranslation()
  const [cursor, setCursor] = useState(() => selectedDay ?? new Date())

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDayIndex = new Date(year, month, 1).getDay()
  const today = new Date()

  // Un solo recorrido por mes en vez de uno por casilla.
  const daysWithEvents = useMemo(() => {
    const set = new Set<number>()
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day)
      if (events.some((e) => eventTouchesDay(e.starts_at, e.ends_at, date))) set.add(day)
    }
    return set
  }, [events, year, month, daysInMonth])

  const rawMonth = cursor.toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'es-CL', {
    month: 'long',
    year: 'numeric',
  })
  // Solo la inicial: CSS `capitalize` producía "Diciembre De 2026".
  const monthName = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1)
  const weekdays = i18n.language === 'en' ? WEEKDAYS_EN : WEEKDAYS_ES

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('events.goToDate', 'Ir a una fecha')}
      contentClassName="events-shell !bg-[var(--events-paper)] border border-[var(--events-line)] sm:max-w-sm rounded-3xl shadow-2xl"
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-[var(--events-ink)]">
          {monthName}
        </h3>
        <div className="flex gap-1">
          <button
            type="button"
            className="events-icon-btn border-0 bg-transparent"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            aria-label={t('events.prevMonth', 'Mes anterior')}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="events-icon-btn border-0 bg-transparent"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            aria-label={t('events.nextMonth', 'Mes siguiente')}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mb-2 grid grid-cols-7 gap-1 text-center">
        {weekdays.map((d, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="text-[11.5px] font-semibold text-[var(--events-quiet)]"
          >
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: firstDayIndex }).map((_, i) => (
          <div key={`empty-${i}`} />
        ))}

        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1
          const date = new Date(year, month, day)
          const isSelected = selectedDay ? sameDay(date, selectedDay) : false
          const isToday = sameDay(date, today)

          return (
            <button
              key={day}
              type="button"
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => {
                onSelectDay(date)
                onOpenChange(false)
              }}
              className={`ui-press relative flex aspect-square cursor-pointer flex-col items-center justify-center rounded-full border-0 text-[12.5px] font-semibold tabular-nums transition-colors ${
                isSelected
                  ? 'bg-[var(--events-ink)] text-[var(--events-paper)]'
                  : isToday
                    ? 'bg-[var(--events-red-soft)] text-[var(--events-red)]'
                    : 'bg-transparent text-[var(--events-ink)] hover:bg-[var(--events-wash)]'
              }`}
            >
              <span className={daysWithEvents.has(day) ? '-translate-y-0.5' : ''}>{day}</span>
              {daysWithEvents.has(day) && (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1.5 h-1 w-1 rounded-full ${
                    isSelected ? 'bg-[var(--events-paper)]' : 'bg-[var(--events-red)]'
                  }`}
                />
              )}
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
