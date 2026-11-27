<template>
  <div class="min-h-screen bg-app flex flex-col items-center justify-center p-6 text-text-primary">
    <div class="max-w-md w-full bg-surface border border-border rounded-3xl p-8 shadow-xl animate-in fade-in duration-700">
      <div class="text-center mb-8">
        <h1 class="text-2xl font-bold mb-2">
          {{ codeSent ? 'Reset Password' : 'Forgot Password' }}
        </h1>
        <p class="text-sm text-text-secondary">
          {{
            codeSent
              ? `Enter the 6-digit code sent to ${email} and your new password.`
              : "Enter your email and we'll send you a verification code to reset your password."
          }}
        </p>
      </div>

      <form v-if="!codeSent" @submit.prevent="handleRequestCode" class="space-y-6">
        <div>
          <label for="email" class="block text-sm font-medium mb-1.5">Email address</label>
          <input
            id="email"
            v-model="email"
            type="email"
            required
            class="w-full px-4 py-3 bg-surface-2 border border-border rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent transition-shadow outline-none"
            placeholder="you@example.com"
          />
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="w-full py-3 bg-primary text-white font-bold rounded-xl hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {{ loading ? 'Sending...' : 'Send Reset Code' }}
        </button>

        <div
          v-if="message"
          :class="error ? 'text-red-500 bg-red-50' : 'text-green-500 bg-green-50'"
          class="p-3 rounded-lg text-sm text-center"
        >
          {{ message }}
        </div>

        <div class="text-center pt-2">
          <router-link to="/login" class="text-sm font-medium text-text-secondary hover:text-primary transition-colors">
            Back to login
          </router-link>
        </div>
      </form>

      <form v-else @submit.prevent="handleResetPassword" class="space-y-5">
        <div>
          <label for="reset-code" class="block text-sm font-medium mb-1.5">Verification Code</label>
          <input
            id="reset-code"
            v-model="code"
            type="text"
            inputmode="numeric"
            maxlength="6"
            required
            class="w-full px-4 py-3 bg-surface-2 border border-border rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent transition-shadow outline-none tracking-widest text-center font-semibold"
            placeholder="123456"
          />
        </div>

        <div>
          <label for="new-password" class="block text-sm font-medium mb-1.5">New Password</label>
          <input
            id="new-password"
            v-model="newPassword"
            type="password"
            required
            minlength="8"
            class="w-full px-4 py-3 bg-surface-2 border border-border rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent transition-shadow outline-none"
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          :disabled="loading || newPassword.length < 8 || code.length < 6"
          class="w-full py-3 bg-primary text-white font-bold rounded-xl hover:bg-primary-600 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {{ loading ? 'Resetting...' : 'Reset Password' }}
        </button>

        <div
          v-if="message"
          :class="error ? 'text-red-500 bg-red-50' : 'text-green-500 bg-green-50'"
          class="p-3 rounded-lg text-sm text-center"
        >
          {{ message }}
        </div>

        <div class="text-center pt-2">
          <button
            type="button"
            @click="codeSent = false; message = ''"
            class="text-sm font-medium text-text-secondary hover:text-primary transition-colors cursor-pointer"
          >
            Use a different email
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useSignIn } from '@clerk/vue';
import { useToast } from 'vue-toastification';
import { useAuthStore } from '../stores/auth';

const router = useRouter();
const toast = useToast();
const authStore = useAuthStore();
const { signIn, setActive } = useSignIn();

const email = ref('');
const code = ref('');
const newPassword = ref('');
const codeSent = ref(false);
const loading = ref(false);
const message = ref('');
const error = ref(false);

const handleRequestCode = async () => {
  if (!signIn.value) {
    error.value = true;
    message.value = 'Authentication service is still loading. Please try again.';
    return;
  }
  loading.value = true;
  message.value = '';
  error.value = false;

  try {
    await signIn.value.create({
      strategy: 'reset_password_email_code',
      identifier: email.value,
    });
    codeSent.value = true;
    message.value = 'Check your email for the 6-digit verification code.';
  } catch (err) {
    error.value = true;
    message.value =
      err?.errors?.[0]?.longMessage ||
      err?.errors?.[0]?.message ||
      err?.message ||
      'Request failed';
  } finally {
    loading.value = false;
  }
};

const handleResetPassword = async () => {
  if (!signIn.value || !setActive.value) return;
  loading.value = true;
  message.value = '';
  error.value = false;

  try {
    const result = await signIn.value.attemptFirstFactor({
      strategy: 'reset_password_email_code',
      code: code.value,
      password: newPassword.value,
    });

    if (result.status === 'complete') {
      await setActive.value({ session: result.createdSessionId });
      if (window.Clerk?.user) {
        await authStore.syncWithClerk(window.Clerk.user, true);
      }
      toast.success('Password reset successfully!');
      router.push('/memories');
    } else {
      error.value = true;
      message.value = 'Additional verification is required.';
    }
  } catch (err) {
    error.value = true;
    message.value =
      err?.errors?.[0]?.longMessage ||
      err?.errors?.[0]?.message ||
      err?.message ||
      'Password reset failed.';
  } finally {
    loading.value = false;
  }
};
</script>
