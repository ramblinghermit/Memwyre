<template>
  <div class="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-5 lg:px-6 py-6 no-scrollbar flex flex-col min-h-0 overflow-y-auto overflow-x-hidden select-none">
    
    <!-- Top Header -->
    <div class="mb-6 shrink-0">
      <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Settings</h2>
      <p class="text-xs sm:text-sm text-gray-500 dark:text-zinc-400 mt-1">Manage your workspace preferences, appearance, and account credentials.</p>
    </div>

    <!-- Category Filter Tabs -->
    <div class="flex items-center gap-1.5 pb-3 border-b border-gray-200 dark:border-zinc-800 shrink-0 mb-6 overflow-x-auto no-scrollbar">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        @click="activeTab = tab.id"
        :class="[
          activeTab === tab.id
            ? 'bg-gray-900 text-white dark:bg-zinc-800 dark:text-white font-medium shadow-2xs'
            : 'text-gray-500 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-zinc-200 hover:bg-gray-100 dark:hover:bg-zinc-900/60',
          'px-3.5 py-1 rounded-full text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap'
        ]"
      >
        {{ tab.name }}
      </button>
    </div>

    <!-- Flushed Settings Sections -->
    <div class="space-y-8 pb-12 divide-y divide-gray-200/80 dark:divide-zinc-800">
      
      <!-- 1. GENERAL / APPEARANCE -->
      <section v-show="activeTab === 'general' || activeTab === 'all'" class="space-y-6 pt-2 first:pt-0">
        <div>
          <h3 class="text-xs font-semibold text-gray-400 dark:text-zinc-500 uppercase tracking-wider">Appearance</h3>
          <p class="text-xs sm:text-sm text-gray-500 dark:text-zinc-400 mt-0.5">Customize the workspace look and feel.</p>
        </div>

        <div class="flex items-center justify-between gap-4 py-3 border-b border-gray-100 dark:border-zinc-800/60">
          <div>
            <span class="text-sm font-semibold text-gray-900 dark:text-zinc-100">Theme</span>
            <p class="text-xs sm:text-[13px] text-gray-500 dark:text-zinc-400 mt-0.5">Choose between light, dark, or system matching theme.</p>
          </div>
          <ThemeToggle />
        </div>

        <div class="space-y-4 pt-2">
          <div>
            <h3 class="text-xs font-semibold text-gray-400 dark:text-zinc-500 uppercase tracking-wider">Preferences</h3>
            <p class="text-xs sm:text-sm text-gray-500 dark:text-zinc-400 mt-0.5">Control automated memory indexing and user experience.</p>
          </div>

          <div class="flex items-center justify-between gap-4 py-3 border-b border-gray-100 dark:border-zinc-800/60">
            <div>
              <span class="text-sm font-semibold text-gray-900 dark:text-zinc-100">Auto-Approve New Memories</span>
              <p class="text-xs sm:text-[13px] text-gray-500 dark:text-zinc-400 mt-0.5 max-w-lg leading-relaxed">Automatically index memories captured from IDE extensions without waiting in the inbox.</p>
            </div>
            <button 
              @click="toggleAutoApprove" 
              :class="settings.auto_approve ? 'bg-[#1D9BF0]' : 'bg-gray-200 dark:bg-zinc-700'" 
              class="relative inline-flex flex-shrink-0 h-6 w-11 border-2 border-transparent rounded-full cursor-pointer transition-colors ease-in-out duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#1D9BF0]"
            >
              <span 
                aria-hidden="true" 
                :class="settings.auto_approve ? 'translate-x-5 bg-white' : 'translate-x-0 bg-white'" 
                class="pointer-events-none inline-block h-5 w-5 rounded-full shadow-xs transform ring-0 transition ease-in-out duration-200"
              ></span>
            </button>
          </div>
        </div>
      </section>

      <!-- 2. ACCOUNT SETTINGS -->
      <section v-show="activeTab === 'account' || activeTab === 'all'" class="space-y-8 pt-8 first:pt-0">
        <div>
          <h3 class="text-xs font-semibold text-gray-400 dark:text-zinc-500 uppercase tracking-wider">Account Profile & Verification</h3>
          <p class="text-xs sm:text-sm text-gray-500 dark:text-zinc-400 mt-0.5">Manage your name, email verification, password, connected social logins, and active sessions.</p>
        </div>

        <!-- Full Name -->
        <div class="py-2 space-y-2.5 border-b border-gray-100 dark:border-zinc-800/60 pb-6">
          <label class="block text-xs sm:text-sm font-medium text-gray-700 dark:text-zinc-300">Display Name</label>
          <div class="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              v-model="profileName"
              type="text"
              placeholder="Your name"
              class="bg-white dark:bg-zinc-900 block w-full sm:max-w-md text-sm border border-gray-200 dark:border-zinc-700 rounded-xl py-2 px-3.5 text-gray-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1D9BF0]/30 focus:border-[#1D9BF0]"
            >
            <button
              @click="saveProfileName"
              :disabled="savingProfile"
              class="bg-gray-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 font-semibold px-4 py-2 rounded-xl text-xs sm:text-sm transition-all disabled:opacity-50 cursor-pointer shrink-0 self-start sm:self-auto"
            >
              {{ savingProfile ? 'Saving...' : 'Save Name' }}
            </button>
          </div>
        </div>

        <!-- Email & Verification -->
        <div class="py-2 space-y-3 border-b border-gray-100 dark:border-zinc-800/60 pb-6">
          <label class="block text-xs sm:text-sm font-medium text-gray-700 dark:text-zinc-300">Email address</label>
          <div class="flex flex-col sm:flex-row sm:items-center gap-3">
            <input 
              type="email" 
              disabled 
              :value="authStore.user?.email || 'user@example.com'" 
              class="bg-gray-100/80 dark:bg-zinc-800/80 block w-full sm:max-w-md text-sm border border-gray-200 dark:border-zinc-700 rounded-xl py-2 px-3.5 text-gray-700 dark:text-zinc-200 cursor-not-allowed"
            >
            <div class="flex items-center gap-2">
              <span v-if="authStore.user?.is_verified" class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Verified
              </span>
              <span v-else class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                Unverified
              </span>
            </div>
          </div>

          <div v-if="authStore.user && !authStore.user.is_verified" class="mt-3 p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/40 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p class="text-xs sm:text-sm text-amber-700 dark:text-amber-300">Verify your email address with a 6-digit code.</p>
              <button
                @click="sendVerificationCode"
                :disabled="resendingEmail"
                class="inline-flex items-center px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg text-white bg-[#1D9BF0] hover:bg-[#1A8CD8] transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              >
                {{ resendingEmail ? 'Sending...' : (verifyingCodeSent ? 'Resend Code' : 'Send Verification Code') }}
              </button>
            </div>
            <div v-if="verifyingCodeSent" class="flex flex-col sm:flex-row gap-2">
              <input
                v-model="emailOtpCode"
                type="text"
                maxlength="6"
                inputmode="numeric"
                placeholder="Enter 6-digit code"
                class="bg-white dark:bg-zinc-900 text-sm border border-amber-300 dark:border-amber-800 rounded-lg py-1.5 px-3 text-gray-900 dark:text-zinc-100 sm:w-44"
              >
              <button
                @click="confirmEmailOtp"
                :disabled="verifyingOtp || emailOtpCode.length < 6"
                class="px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 cursor-pointer"
              >
                {{ verifyingOtp ? 'Verifying...' : 'Verify Code' }}
              </button>
            </div>
          </div>
        </div>

        <!-- Password Management & Recovery -->
        <div class="py-2 space-y-4 border-b border-gray-100 dark:border-zinc-800/60 pb-6">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 class="text-sm font-semibold text-gray-900 dark:text-zinc-100">
                {{ hasPasswordEnabled ? 'Change Password' : 'Set a Password' }}
              </h4>
              <p class="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
                {{ hasPasswordEnabled ? 'Update your password or recover it via email.' : 'Add a password so you can also sign in with email & password.' }}
              </p>
            </div>
            <router-link to="/forgot-password" class="text-xs font-medium text-[#1D9BF0] hover:underline shrink-0">
              Forgot password?
            </router-link>
          </div>

          <form @submit.prevent="updateUserPassword" class="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <input
              v-if="hasPasswordEnabled"
              v-model="currentPassword"
              type="password"
              autocomplete="current-password"
              placeholder="Current password"
              class="bg-white dark:bg-zinc-900 text-sm border border-gray-200 dark:border-zinc-700 rounded-xl py-2 px-3.5 text-gray-900 dark:text-zinc-100 sm:col-span-2"
            >
            <input
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
              minlength="8"
              placeholder="New password (min 8 chars)"
              class="bg-white dark:bg-zinc-900 text-sm border border-gray-200 dark:border-zinc-700 rounded-xl py-2 px-3.5 text-gray-900 dark:text-zinc-100"
            >
            <input
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
              minlength="8"
              placeholder="Confirm new password"
              class="bg-white dark:bg-zinc-900 text-sm border border-gray-200 dark:border-zinc-700 rounded-xl py-2 px-3.5 text-gray-900 dark:text-zinc-100"
            >
            <div class="sm:col-span-2">
              <button
                type="submit"
                :disabled="updatingPassword || newPassword.length < 8"
                class="bg-[#1D9BF0] hover:bg-[#1A8CD8] text-white font-semibold px-4 py-2 rounded-xl text-xs sm:text-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                {{ updatingPassword ? 'Updating...' : (hasPasswordEnabled ? 'Update Password' : 'Set Password') }}
              </button>
            </div>
          </form>
        </div>

        <!-- Connected Social Logins -->
        <div class="py-2 space-y-3 border-b border-gray-100 dark:border-zinc-800/60 pb-6">
          <div>
            <h4 class="text-sm font-semibold text-gray-900 dark:text-zinc-100">Connected Accounts</h4>
            <p class="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">Link or unlink Google and GitHub for one-click sign-in.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <div
              v-for="provider in socialProviders"
              :key="provider.id"
              class="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60"
            >
              <div>
                <p class="text-sm font-medium text-gray-900 dark:text-zinc-100">{{ provider.label }}</p>
                <p class="text-xs text-gray-500 dark:text-zinc-400">
                  {{ provider.account ? (provider.account.emailAddress || provider.account.username || 'Connected') : 'Not connected' }}
                </p>
              </div>
              <button
                v-if="!provider.account"
                @click="connectSocial(provider.strategy)"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
              >
                Connect
              </button>
              <button
                v-else
                @click="disconnectSocial(provider.account)"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>

        <!-- Active Sessions -->
        <div class="py-2 space-y-3 border-b border-gray-100 dark:border-zinc-800/60 pb-6">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h4 class="text-sm font-semibold text-gray-900 dark:text-zinc-100">Active Sessions</h4>
              <p class="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">Devices currently signed in to your account.</p>
            </div>
            <button
              @click="handleLogout"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-300 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Sign out
            </button>
          </div>
          <div v-if="activeSessions.length" class="space-y-2 max-w-2xl">
            <div
              v-for="sess in activeSessions"
              :key="sess.id"
              class="flex items-center justify-between p-3 rounded-xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 text-xs sm:text-sm"
            >
              <div>
                <p class="font-medium text-gray-900 dark:text-zinc-100">
                  {{ sess.latestActivity?.browserName || 'Browser' }} on {{ sess.latestActivity?.deviceType || 'Device' }}
                  <span v-if="sess.id === currentSessionId" class="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    Current
                  </span>
                </p>
                <p class="text-xs text-gray-500 dark:text-zinc-400">
                  {{ sess.latestActivity?.city || '' }} {{ sess.latestActivity?.country || '' }} · Last active {{ formatDate(sess.lastActiveAt) }}
                </p>
              </div>
              <button
                v-if="sess.id !== currentSessionId"
                @click="revokeSession(sess)"
                class="px-2.5 py-1 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                Revoke
              </button>
            </div>
          </div>
        </div>

        <!-- Danger Zone -->
        <div class="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 class="text-sm font-semibold text-red-600 dark:text-red-400">Delete Account</h4>
            <p class="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">Permanently delete your Clerk authentication account and deactivate access.</p>
          </div>
          <button
            @click="showDeleteAccountModal = true"
            class="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Delete Account
          </button>
        </div>
      </section>

      <!-- 3. API KEYS & DEVELOPER ACCESS -->
      <section v-show="activeTab === 'api' || activeTab === 'all'" class="space-y-5 pt-8 first:pt-0">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-xs font-semibold text-gray-400 dark:text-zinc-500 uppercase tracking-wider">API & MCP Keys</h3>
            <p class="text-xs sm:text-sm text-gray-500 dark:text-zinc-400 mt-0.5">Authenticate Cursor, Claude Code, Windsurf, and agent connectors.</p>
          </div>
          <button
            @click="showAddKeyForm = !showAddKeyForm"
            class="bg-[#1D9BF0] hover:bg-[#1A8CD8] text-white font-semibold px-3.5 py-1.5 rounded-full text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-95 shrink-0 self-start sm:self-auto"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4" />
            </svg>
            <span>Create Key</span>
          </button>
        </div>

        <!-- Create Key Form Drawer -->
        <div v-if="showAddKeyForm" class="p-4 rounded-2xl bg-gray-100/80 dark:bg-zinc-800/80 border border-gray-200/80 dark:border-zinc-700/80 space-y-2.5">
          <label class="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-zinc-300">Key Name</label>
          <div class="flex gap-2">
            <input
              v-model="newKeyName"
              @keyup.enter="generateKey"
              placeholder="e.g. Cursor IDE, Claude CLI..."
              class="flex-1 min-w-0 bg-white dark:bg-zinc-900 text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-zinc-500 rounded-xl px-3.5 py-2 border border-gray-200 dark:border-zinc-700 focus:outline-none focus:border-gray-900 dark:focus:border-white"
            />
            <button
              @click="generateKey"
              :disabled="generatingKey || !newKeyName.trim()"
              class="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1D9BF0] hover:bg-[#1A8CD8] rounded-xl transition-all disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              {{ generatingKey ? 'Generating...' : 'Generate' }}
            </button>
          </div>
        </div>

        <!-- Newly Generated Key Box -->
        <div v-if="justGeneratedKey" class="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300">Key Created — Copy it now (won't be shown again)</span>
            <button @click="copyGeneratedKey" class="text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
              {{ keyCopied ? 'Copied!' : 'Copy Key' }}
            </button>
          </div>
          <code class="block text-xs font-mono p-2.5 bg-white dark:bg-zinc-900 rounded-lg text-gray-800 dark:text-zinc-200 break-all select-all border border-emerald-200/50 dark:border-emerald-900/30">
            {{ justGeneratedKey }}
          </code>
        </div>

        <!-- Existing Keys List (Flushed rows) -->
        <div class="space-y-1 divide-y divide-gray-100 dark:divide-zinc-800/60">
          <div v-if="apiKeys.length === 0" class="text-center py-6 text-xs sm:text-sm text-gray-400 dark:text-zinc-500">
            No API keys generated yet. Create one to authenticate MCP servers and agents.
          </div>
          <div
            v-for="k in apiKeys"
            :key="k.id"
            class="flex items-center justify-between py-3 px-1 group"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-7 h-7 rounded-lg bg-gray-100 dark:bg-zinc-800 border border-gray-200/60 dark:border-zinc-700/50 flex items-center justify-center text-gray-500 dark:text-zinc-400 shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>
              </div>
              <div class="flex flex-col min-w-0">
                <span class="text-sm font-semibold text-gray-900 dark:text-zinc-100 truncate">{{ k.name }}</span>
                <span class="text-xs text-gray-400 dark:text-zinc-500 font-mono">{{ k.masked_key || '••••••••••••••••' }}</span>
              </div>
            </div>
            <button
              @click="deleteKey(k.id)"
              class="text-gray-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
              title="Revoke Key"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </button>
          </div>
        </div>
      </section>

    </div>

    <!-- Confirmation Modal -->
    <ConfirmationModal
      :is-open="showDeleteModal"
      title="Revoke Key"
      message="Are you sure you want to revoke this API key? Connected tools and MCP clients using this key will immediately lose access."
      confirm-text="Revoke"
      :loading="deletingKey"
      @confirm="confirmDeleteKey"
      @cancel="showDeleteModal = false"
    />
    <ConfirmationModal
      :is-open="showDeleteAccountModal"
      title="Delete Account"
      message="Are you sure you want to permanently delete your account? You will be signed out immediately."
      confirm-text="Delete Account"
      :is-danger="true"
      :loading="deletingAccount"
      @close="showDeleteAccountModal = false"
      @confirm="confirmDeleteAccount"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useRouter } from 'vue-router';
import api from '../services/api';
import apiKeysService from '../services/apiKeys';
import ThemeToggle from '../components/ThemeToggle.vue';
import ConfirmationModal from '../components/ConfirmationModal.vue';
import { useToast } from 'vue-toastification';

const authStore = useAuthStore();
const router = useRouter();
const toast = useToast();

const activeTab = ref('general');
const tabs = [
  { id: 'general', name: 'General & Appearance' },
  { id: 'account', name: 'Account' },
  { id: 'api', name: 'API & MCP Keys' }
];

const settings = ref({ auto_approve: true });
const resendingEmail = ref(false);
const verifyingCodeSent = ref(false);
const emailOtpCode = ref('');
const verifyingOtp = ref(false);

const profileName = ref(authStore.user?.name || '');
const savingProfile = ref(false);

const currentPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const updatingPassword = ref(false);

const activeSessions = ref([]);
const showDeleteAccountModal = ref(false);
const deletingAccount = ref(false);

const clerkUser = computed(() => (typeof window !== 'undefined' ? window.Clerk?.user : null));
const currentSessionId = computed(() => (typeof window !== 'undefined' ? window.Clerk?.session?.id : null));
const hasPasswordEnabled = computed(() => Boolean(clerkUser.value?.passwordEnabled));

const socialProviders = computed(() => {
  const accounts = clerkUser.value?.externalAccounts || [];
  return [
    {
      id: 'google',
      label: 'Google',
      strategy: 'oauth_google',
      account: accounts.find((a) => a.provider === 'google'),
    },
    {
      id: 'github',
      label: 'GitHub',
      strategy: 'oauth_github',
      account: accounts.find((a) => a.provider === 'github'),
    },
  ];
});

const apiKeys = ref([]);
const showAddKeyForm = ref(false);
const newKeyName = ref("");
const generatingKey = ref(false);
const justGeneratedKey = ref(null);
const keyCopied = ref(false);
const keyToDelete = ref(null);
const showDeleteModal = ref(false);
const deletingKey = ref(false);

onMounted(() => {
  loadSettings();
  loadApiKeys();
  loadSessions();
  if (authStore.user?.name) profileName.value = authStore.user.name;
});

const loadSettings = async () => {
  try {
    const res = await api.get('/user/settings');
    settings.value = { ...settings.value, ...res.data };
  } catch (err) {
    console.error(err);
  }
};

const toggleAutoApprove = async () => {
  const newVal = !settings.value.auto_approve;
  settings.value.auto_approve = newVal;
  try {
    await api.patch('/user/settings', { auto_approve: newVal });
    toast.success("Preferences updated");
  } catch {
    settings.value.auto_approve = !newVal;
    toast.error("Failed to update preferences");
  }
};

const saveProfileName = async () => {
  if (!clerkUser.value) return;
  savingProfile.value = true;
  try {
    const parts = profileName.value.trim().split(/\s+/).filter(Boolean);
    await clerkUser.value.update({
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' ') || '',
    });
    await authStore.fetchUser();
    toast.success('Profile updated');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Failed to update profile.');
  } finally {
    savingProfile.value = false;
  }
};

const sendVerificationCode = async () => {
  if (resendingEmail.value || !clerkUser.value?.primaryEmailAddress) return;
  resendingEmail.value = true;
  try {
    await clerkUser.value.primaryEmailAddress.prepareVerification({ strategy: 'email_code' });
    verifyingCodeSent.value = true;
    toast.success('Verification code sent! Please check your inbox.');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Failed to send verification code.');
  } finally {
    resendingEmail.value = false;
  }
};

const confirmEmailOtp = async () => {
  if (!clerkUser.value?.primaryEmailAddress || emailOtpCode.value.length < 6) return;
  verifyingOtp.value = true;
  try {
    await clerkUser.value.primaryEmailAddress.attemptVerification({ code: emailOtpCode.value });
    await authStore.fetchUser();
    verifyingCodeSent.value = false;
    emailOtpCode.value = '';
    toast.success('Email verified!');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Invalid verification code.');
  } finally {
    verifyingOtp.value = false;
  }
};

const updateUserPassword = async () => {
  if (!clerkUser.value) return;
  if (newPassword.value !== confirmPassword.value) {
    toast.error('Passwords do not match.');
    return;
  }
  updatingPassword.value = true;
  try {
    const payload = { newPassword: newPassword.value };
    if (hasPasswordEnabled.value) {
      payload.currentPassword = currentPassword.value;
    }
    await clerkUser.value.updatePassword(payload);
    currentPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
    toast.success('Password updated successfully.');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Failed to update password.');
  } finally {
    updatingPassword.value = false;
  }
};

const connectSocial = async (strategy) => {
  if (!clerkUser.value) return;
  try {
    const ext = await clerkUser.value.createExternalAccount({
      strategy,
      redirectUrl: `${window.location.origin}/sso-callback`,
    });
    const url = ext?.verification?.externalVerificationRedirectURL;
    if (url) window.location.href = url.toString();
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Could not connect account.');
  }
};

const disconnectSocial = async (account) => {
  if (!account) return;
  try {
    await account.destroy();
    await clerkUser.value?.reload();
    toast.success('Account disconnected.');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Could not disconnect account.');
  }
};

const loadSessions = async () => {
  if (!clerkUser.value?.getSessions) return;
  try {
    activeSessions.value = await clerkUser.value.getSessions();
  } catch (err) {
    console.warn('Failed to load Clerk sessions:', err);
  }
};

const formatDate = (val) => {
  if (!val) return 'Recently';
  try {
    return new Date(val).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Recently';
  }
};

const revokeSession = async (sess) => {
  try {
    await sess.revoke();
    activeSessions.value = activeSessions.value.filter((s) => s.id !== sess.id);
    toast.success('Session revoked.');
  } catch (err) {
    toast.error('Failed to revoke session.');
  }
};

const handleLogout = async () => {
  await authStore.logout();
  router.push('/login');
};

const confirmDeleteAccount = async () => {
  if (!clerkUser.value) return;
  deletingAccount.value = true;
  try {
    await clerkUser.value.delete();
    await authStore.logout();
    router.push('/login');
  } catch (err) {
    toast.error(err?.errors?.[0]?.longMessage || err?.message || 'Failed to delete account.');
  } finally {
    deletingAccount.value = false;
    showDeleteAccountModal.value = false;
  }
};

const loadApiKeys = async () => {
  try {
    const res = await apiKeysService.listKeys();
    apiKeys.value = res.data;
  } catch (err) {
    console.error("Failed to list keys", err);
  }
};

const generateKey = async () => {
  if (!newKeyName.value.trim()) return;
  generatingKey.value = true;
  try {
    const res = await apiKeysService.createKey(newKeyName.value.trim());
    justGeneratedKey.value = res.data.key;
    toast.success("API Key generated successfully");
    newKeyName.value = "";
    showAddKeyForm.value = false;
    loadApiKeys();
  } catch {
    toast.error("Failed to generate key");
  } finally {
    generatingKey.value = false;
  }
};

const copyGeneratedKey = async () => {
  if (justGeneratedKey.value) {
    await navigator.clipboard.writeText(justGeneratedKey.value);
    keyCopied.value = true;
    toast.success("Key copied to clipboard");
    setTimeout(() => (keyCopied.value = false), 2000);
  }
};

const deleteKey = (id) => {
  keyToDelete.value = id;
  showDeleteModal.value = true;
};

const confirmDeleteKey = async () => {
  if (!keyToDelete.value) return;
  deletingKey.value = true;
  try {
    await apiKeysService.revokeKey(keyToDelete.value);
    toast.success("Key revoked");
    showDeleteModal.value = false;
    keyToDelete.value = null;
    loadApiKeys();
  } catch {
    toast.error("Failed to revoke key");
  } finally {
    deletingKey.value = false;
  }
};
</script>
