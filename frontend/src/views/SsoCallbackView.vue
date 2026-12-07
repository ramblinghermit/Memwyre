<template>
  <div class="min-h-screen flex flex-col items-center justify-center bg-[#FAF6F0] dark:bg-[#111111] px-4">
    <LoadingLogo size="lg" class="mb-4" />
    <p class="text-sm font-medium text-zinc-600 dark:text-zinc-400">{{ statusText }}</p>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useClerk } from '@clerk/vue';
import { useAuthStore } from '../stores/auth';
import LoadingLogo from '@/components/common/LoadingLogo.vue';
import { completeCliAuthRedirect, getPendingCliAuth } from '../utils/cliAuth';

const clerk = useClerk();
const router = useRouter();
const authStore = useAuthStore();
const statusText = ref('Completing sign-in...');

onMounted(async () => {
  try {
    if (!clerk.value) {
      throw new Error('Clerk not initialized');
    }
    const pending = getPendingCliAuth();
    const fallbackUrl = (pending.cliPort || pending.redirectUri) ? '/login?cli_complete=1' : '/memories';
    await clerk.value.handleRedirectCallback({
      signInFallbackRedirectUrl: fallbackUrl,
      signUpFallbackRedirectUrl: fallbackUrl,
    });

    if (window.Clerk?.user) {
      await authStore.syncWithClerk(window.Clerk.user, true);
    }

    try {
      const redirected = await completeCliAuthRedirect();
      if (redirected) return;
    } catch (e) {
      console.error('Failed to generate CLI token after SSO', e);
    }

    router.replace('/memories');
  } catch (err) {
    console.error('SSO callback error:', err);
    statusText.value = 'Sign-in failed. Redirecting...';
    router.replace('/login?error=OAuth_Failed');
  }
});
</script>
