/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface Window {
  __deferredPwaPrompt?: BeforeInstallPromptEvent
}

declare const __APP_VERSION__: string
declare const __BUILD_ID__: string
declare const __CHANGELOG__: readonly {
  title: string
  version: string | null
  date: string | null
  items: string[]
}[]
