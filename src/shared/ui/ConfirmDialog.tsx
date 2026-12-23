import { Dialog } from './Dialog'
import { Button } from './Button'

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  onConfirm: () => void
  danger?: boolean
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText = 'Aceptar',
  cancelText = 'Cancelar',
  onConfirm,
  danger = true,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
    >
      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="secondary"
          className="rounded-2xl font-semibold bg-subtle text-stone-700 hover:bg-stone-200 dark:text-stone-200 dark:hover:bg-white/[0.12]"
          onClick={() => onOpenChange(false)}
        >
          {cancelText}
        </Button>
        <Button
          // Con el foco aquí, Enter confirma.
          autoFocus
          onClick={() => {
            onConfirm()
            onOpenChange(false)
          }}
          className={`rounded-2xl font-semibold shadow-xs ${
            danger
              ? 'bg-brand hover:bg-brand-dark text-white'
              : 'bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900'
          }`}
        >
          {confirmText}
        </Button>
      </div>
    </Dialog>
  )
}
