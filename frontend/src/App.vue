<script setup>
import { RouterView } from 'vue-router'
import { onMounted, ref, watch } from 'vue'
import { useAuth, useUser } from '@clerk/vue'
import { useThemeStore } from './stores/theme'
import { useAuthStore } from './stores/auth'
import { useProjectStore } from './stores/project'
import { useBillingStore } from './stores/billing'

const isClient = typeof window !== 'undefined'
if (isClient) {
  useThemeStore()
}

const authStore = isClient ? useAuthStore() : null
const hasClerkKey = isClient && Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY)
const lastSyncedKey = ref(null)

if (hasClerkKey) {
  const clerkAuth = useAuth()
  const clerkUserState = useUser()

  watch(
    [() => clerkAuth.isLoaded.value, () => clerkAuth.isSignedIn.value, () => clerkUserState.user.value?.id],
    async ([isLoaded, isSignedIn, clerkUserId]) => {
      if (!isLoaded || !authStore) return
      const syncKey = `${Boolean(isSignedIn)}:${clerkUserId || ''}`
      if (lastSyncedKey.value === syncKey) return
      lastSyncedKey.value = syncKey

      await authStore.syncWithClerk(clerkUserState.user.value, Boolean(isSignedIn))
      if (isSignedIn) {
        const projectStore = useProjectStore()
        const billingStore = useBillingStore()
        await Promise.allSettled([
          projectStore.fetchProjects(),
          billingStore.fetchStatus(),
        ])
      }
    },
    { immediate: true }
  )
}

onMounted(async () => {
  const antiFlash = document.getElementById('anti-flash')
  if (antiFlash) antiFlash.remove()
  document.documentElement.removeAttribute('data-app-domain')

  if (!hasClerkKey && authStore?.isAuthenticated) {
    try {
      await authStore.fetchUser()
      const projectStore = useProjectStore()
      const billingStore = useBillingStore()
      await Promise.allSettled([
        projectStore.fetchProjects(),
        billingStore.fetchStatus(),
      ])
    } catch (e) {
      // Keep app usable even if profile sync fails.
    }
  }
})
</script>

<template>
  <div class="min-h-screen text-[#2D2B2A] dark:text-[#FAF6F0] relative">
    <RouterView />
  </div>
</template>

<style>
/* Global styles are imported in main.js via style.css */
</style>
