<template>
  <div class="min-h-screen flex items-center justify-center font-sans text-zinc-900 dark:text-zinc-100 bg-[#FDFCFB] dark:bg-[#141414] p-4 sm:p-6 lg:p-8">
    <div class="w-full max-w-[440px] py-8 space-y-6 animate-in fade-in duration-300">
      <div>
        <router-link to="/" class="inline-block mb-4 group transition-opacity hover:opacity-80">
          <img src="/logo.png" alt="Memwyre" class="h-8 w-auto dark:invert opacity-95" />
        </router-link>
        <h1 class="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mb-1.5">
          {{ codeSent ? 'Enter verification code' : 'Reset your password' }}
        </h1>
        <p class="text-sm text-zinc-500 dark:text-zinc-400">
          {{
            codeSent
              ? `We sent a 6-digit code to ${email}. Enter it below with your new password.`
              : "Enter your email address and we'll send you a 6-digit recovery code."
          }}
        </p>
      </div>

      <!-- Step 1: Request Reset Code -->
      <form v-if="!codeSent" @submit.prevent="handleRequestCode" class="space-y-4">
        <div>
          <label for="forgot-email" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-1.5">
            Email address
          </label>
          <input
            id="forgot-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="name@company.com"
            class="appearance-none block w-full px-3.5 py-2.5 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-gray-900/20 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-white text-sm transition-all duration-200"
          />
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="w-full flex justify-center items-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-[#1D9BF0] hover:bg-[#1A8CD8] shadow-sm disabled:opacity-50 transition-all duration-200 cursor-pointer"
        >
          <LoadingLogo v-if="loading" size="sm" class="mr-2 h-4 w-4" />
          {{ loading ? 'Sending code...' : 'Send recovery code' }}
        </button>

        <div
          v-if="message"
          :class="error ? 'border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/15 text-red-600 dark:text-red-400' : 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-900/15 text-emerald-700 dark:text-emerald-400'"
          class="p-3 rounded-lg border text-xs sm:text-sm font-medium text-center"
        >
          {{ message }}
        </div>

        <div class="text-center pt-2">
          <router-link to="/login" class="text-xs font-semibold text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors">
            ← Back to sign in
          </router-link>
        </div>
      </form>

      <!-- Step 2: 6-digit Code + New Password -->
      <form v-else @submit.prevent="handleResetPassword" class="space-y-4">
        <div>
          <label class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-2">
            Verification code
          </label>
          <div class="flex justify-between gap-2" @paste="onOtpPaste">
            <input
              v-for="(digit, index) in otpDigits"
              :key="index"
              :ref="(el) => { if (el) otpRefs[index] = el }"
              v-model="otpDigits[index]"
              type="text"
              inputmode="numeric"
              maxlength="1"
              @input="onOtpInput(index, $event)"
              @keydown="onOtpKeydown(index, $event)"
              class="w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-semibold bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D9BF0]/30 focus:border-[#1D9BF0] transition-all"
            />
          </div>
        </div>

        <div>
          <label for="new-password" class="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider mb-1.5">
            New password
          </label>
          <div class="relative">
            <input
              id="new-password"
              v-model="newPassword"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              required
              minlength="8"
              placeholder="At least 8 characters"
              class="appearance-none block w-full px-3.5 py-2.5 pr-10 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-gray-900/20 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-white text-sm transition-all duration-200"
            />
            <button
              type="button"
              @click="showPassword = !showPassword"
              class="absolute inset-y-0 right-0 flex items-center pr-3 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors cursor-pointer"
            >
              <svg v-if="!showPassword" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
              </svg>
            </button>
          </div>
          <div v-if="newPassword.length > 0 && newPassword.length < 8" class="mt-1.5 text-xs text-red-500 font-medium">
            Password must be at least 8 characters.
          </div>
        </div>

        <button
          type="submit"
          :disabled="loading || newPassword.length < 8 || code.length < 6"
          class="w-full flex justify-center items-center py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-[#1D9BF0] hover:bg-[#1A8CD8] shadow-sm disabled:opacity-50 transition-all duration-200 cursor-pointer"
        >
          <LoadingLogo v-if="loading" size="sm" class="mr-2 h-4 w-4" />
          {{ loading ? 'Resetting password...' : 'Reset password' }}
        </button>

        <div
          v-if="message"
          :class="error ? 'border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/15 text-red-600 dark:text-red-400' : 'border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-900/15 text-emerald-700 dark:text-emerald-400'"
          class="p-3 rounded-lg border text-xs sm:text-sm font-medium text-center"
        >
          {{ message }}
        </div>

        <div class="flex items-center justify-between pt-2 text-xs">
          <button
            type="button"
            @click="codeSent = false; message = ''; error = false"
            class="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
          >
            ← Use a different email
          </button>
          <button
            type="button"
            :disabled="resendCooldown > 0 || loading"
            @click="handleRequestCode"
            class="font-semibold text-[#1D9BF0] hover:underline disabled:opacity-50 cursor-pointer"
          >
            {{ resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { useSignIn } from '@clerk/vue';
import { useToast } from 'vue-toastification';
import { useAuthStore } from '../stores/auth';
import LoadingLogo from '@/components/common/LoadingLogo.vue';

const router = useRouter();
const toast = useToast();
const authStore = useAuthStore();
const { signIn, setActive } = useSignIn();

const email = ref('');
const otpDigits = ref(['', '', '', '', '', '']);
const otpRefs = ref([]);
const newPassword = ref('');
const showPassword = ref(false);
const codeSent = ref(false);
const loading = ref(false);
const message = ref('');
const error = ref(false);
const resendCooldown = ref(0);
let _resendTimer = null;

const code = computed(() => otpDigits.value.join(''));

const startResendCooldown = () => {
  clearInterval(_resendTimer);
  resendCooldown.value = 30;
  _resendTimer = setInterval(() => {
    resendCooldown.value -= 1;
    if (resendCooldown.value <= 0) {
      clearInterval(_resendTimer);
      resendCooldown.value = 0;
    }
  }, 1000);
};

onUnmounted(() => {
  clearInterval(_resendTimer);
});

const onOtpInput = (index, event) => {
  const val = event.target.value.replace(/\D/g, '');
  otpDigits.value[index] = val.slice(-1);
  if (val && index < 5) {
    nextTick(() => otpRefs.value[index + 1]?.focus());
  }
};

const onOtpKeydown = (index, event) => {
  if (event.key === 'Backspace' && !otpDigits.value[index] && index > 0) {
    nextTick(() => otpRefs.value[index - 1]?.focus());
  }
};

const onOtpPaste = (event) => {
  event.preventDefault();
  const pasted = (event.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 6);
  pasted.split('').forEach((char, i) => {
    if (i < 6) otpDigits.value[i] = char;
  });
  nextTick(() => {
    const lastFilled = Math.min(pasted.length, 5);
    otpRefs.value[lastFilled]?.focus();
  });
};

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
    otpDigits.value = ['', '', '', '', '', ''];
    startResendCooldown();
    await nextTick();
    otpRefs.value[0]?.focus();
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
