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
import api from '../services/api';
import LoadingLogo from '@/components/common/LoadingLogo.vue';

const clerk = useClerk();
const router = useRouter();
const authStore = useAuthStore();
const statusText = ref('Completing sign-in...');

onMounted(async () => {
  try {
    if (!clerk.value) {
      throw new Error('Clerk not initialized');
    }
    await clerk.value.handleRedirectCallback({
      signInFallbackRedirectUrl: '/memories',
      signUpFallbackRedirectUrl: '/memories',
    });

    if (window.Clerk?.user) {
      await authStore.syncWithClerk(window.Clerk.user, true);
    }

    const redirectUri = sessionStorage.getItem('cli_redirect_uri');
    const cliPort = sessionStorage.getItem('cli_port');
    const clientName = sessionStorage.getItem('cli_client') || 'CLI Auto-Generated';

    if (redirectUri || cliPort) {
      try {
        const res = await api.post('/user/api-keys', { name: clientName });
        const newKey = res.data.key;
        sessionStorage.removeItem('cli_redirect_uri');
        sessionStorage.removeItem('cli_port');
        sessionStorage.removeItem('cli_client');
        const targetUri = cliPort ? `http://localhost:${cliPort}/callback` : redirectUri;
        window.location.href = `${targetUri}?token=${newKey}`;
        return;
      } catch (e) {
        console.error('Failed to generate CLI token after SSO', e);
      }
    }

    router.replace('/memories');
  } catch (err) {
    console.error('SSO callback error:', err);
    statusText.value = 'Sign-in failed. Redirecting...';
    router.replace('/login?error=OAuth_Failed');
  }
});
</script>
