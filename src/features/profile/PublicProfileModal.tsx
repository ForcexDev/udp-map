import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { ProfileView } from './components/ProfileView'
import { fetchPublicProfile, fetchUserPins, fetchUserBadges, fetchBadges } from './publicProfileApi'
import type { Pin } from '@/shared/types/database'
import { useUIStore } from '@/shared/stores/uiStore'
import './profile.css'

interface PublicProfileModalProps {
  userId: string | null
  onClose: () => void
}

// Cerrado no monta nada: sin userId no hay queries ni estado que mantener.
export function PublicProfileModal({ userId, onClose }: PublicProfileModalProps) {
  if (!userId) return null
  return <PublicProfileModalContent userId={userId} onClose={onClose} />
}

function PublicProfileModalContent({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const selectPin = useUIStore((s) => s.selectPin)
  const openPinComments = useUIStore((s) => s.openPinComments)

  const [activeTab, setActiveTab] = useState<'reports' | 'badges'>('reports')

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => fetchPublicProfile(userId),
  })
  const pinsQuery = useQuery({
    queryKey: ['user-pins', userId],
    queryFn: () => fetchUserPins(userId),
  })
  const userBadgesQuery = useQuery({
    queryKey: ['user-badges', userId],
    queryFn: () => fetchUserBadges(userId),
  })
  const allBadgesQuery = useQuery({
    queryKey: ['badges'],
    queryFn: () => fetchBadges(),
  })

  const profile = profileQuery.data
  const loading =
    profileQuery.isLoading ||
    pinsQuery.isLoading ||
    userBadgesQuery.isLoading ||
    allBadgesQuery.isLoading

  const openOnMap = (pin: Pin) => {
    selectPin(pin.id)
    navigate('/mapa')
    onClose()
  }

  const openCommentsOnMap = (pin: Pin) => {
    openPinComments(pin.id)
    navigate('/mapa')
    onClose()
  }

  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        {/* Opaco a propósito: el perfil ajeno es una pantalla, no una tarjeta
            flotando sobre el mapa. */}
        {/* z-4600, por encima del `Dialog` compartido (z-4510).

            El perfil se abre DESDE otro diálogo —la lista de asistentes de un
            evento, la tabla de líderes—, así que es siempre el de encima. Con
            los z-40/z-50 que tenía, abrirlo desde la lista de asistentes lo
            dejaba pintado detrás: existía, respondía al teclado, y solo se veía
            borroso al fondo. */}
        <RadixDialog.Overlay className="fixed inset-0 z-[4600] bg-black/55 backdrop-blur-sm" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="profile-shell fixed inset-0 z-[4610] flex flex-col overflow-hidden premium-shadow
                     border-[var(--profile-line)]
                     sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2
                     sm:h-auto sm:max-h-[85dvh] sm:w-[calc(100vw-4rem)] sm:max-w-xl
                     sm:rounded-3xl sm:border"
        >
          {/* Topbar editorial */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--profile-line)] px-5 pt-[calc(0.875rem+env(safe-area-inset-top,0px))] pb-3 sm:py-3.5">
            <RadixDialog.Title className="profile-heading m-0 text-[18px]">
              {t('profile.title', 'Perfil')}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <button
                type="button"
                className="profile-icon-btn border-0 bg-transparent"
                aria-label={t('common.close', 'Cerrar')}
              >
                <X size={18} strokeWidth={2} />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="hide-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain touch-pan-y pb-safe">
            {loading ? (
              <div className="flex h-40 items-center justify-center">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--profile-red)] border-t-transparent" />
              </div>
            ) : profile ? (
              <ProfileView
                name={profile.name}
                /* profiles_public no expone email (ver PROFILE_PUBLIC_FIELDS):
                   el handle se deriva del nombre. */
                email={null}
                avatarUrl={profile.avatar_url}
                role={profile.role}
                karma={profile.karma}
                createdAt={profile.created_at}
                career={profile.career}
                facultyId={profile.faculty_id}
                pins={pinsQuery.data ?? []}
                pinsLoading={pinsQuery.isLoading}
                badges={allBadgesQuery.data ?? []}
                userBadges={userBadgesQuery.data ?? []}
                badgesLoading={allBadgesQuery.isLoading}
                activeTab={activeTab}
                onTabChange={(v) => setActiveTab(v as 'reports' | 'badges')}
                onViewOnMap={openOnMap}
                onViewComments={openCommentsOnMap}
              />
            ) : (
              <div className="py-12 text-center text-[14px] text-[var(--profile-quiet)]">
                {t('profile.notFound', 'Usuario no encontrado.')}
              </div>
            )}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
