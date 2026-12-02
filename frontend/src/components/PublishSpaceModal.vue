<template>
  <Teleport to="body">
    <div v-if="isOpen" class="relative z-[9999]" aria-labelledby="share-modal-title" role="dialog" aria-modal="true">
      <div
        class="fixed inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-xs transition-opacity"
        @click="$emit('close')"
        aria-hidden="true"
      ></div>

      <div class="fixed inset-0 z-10 w-screen overflow-y-auto">
        <div class="flex min-h-full items-center justify-center p-4">
          <div class="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#1e1e20] text-left shadow-2xl border border-gray-200 dark:border-zinc-800 overflow-hidden">
            <!-- Top Bar -->
            <div class="px-5 pt-4 pb-3 border-b border-gray-100 dark:border-zinc-800 flex items-center justify-between">
              <div class="flex items-center gap-2 min-w-0">
                <h3 id="share-modal-title" class="text-sm font-semibold text-gray-900 dark:text-white">
                  Share
                </h3>
                <span class="text-xs text-gray-400 dark:text-zinc-500 truncate">
                  {{ project?.name }}
                </span>
                <span v-if="status?.published" class="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-zinc-300 font-medium">
                  v{{ status.latest_version }}
                </span>
              </div>
              <button @click="$emit('close')" class="text-gray-400 hover:text-gray-600 dark:hover:text-zinc-200 p-1 cursor-pointer">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- Body -->
            <div class="p-5 space-y-5 text-sm">
              <div v-if="loading" class="py-6 text-center text-xs text-gray-500 dark:text-zinc-400">
                Loading...
              </div>

              <template v-else>
                <!-- Owner Row -->
                <div class="flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="w-8 h-8 rounded-full bg-gray-100 dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 flex items-center justify-center text-xs font-semibold text-gray-700 dark:text-zinc-200 shrink-0">
                      {{ ownerInitial }}
                    </div>
                    <div class="min-w-0">
                      <div class="text-xs font-medium text-gray-900 dark:text-white truncate">
                        {{ ownerName }} <span class="text-gray-400 dark:text-zinc-500">(You)</span>
                      </div>
                      <div v-if="ownerEmail" class="text-[11px] text-gray-500 dark:text-zinc-400 truncate">
                        {{ ownerEmail }}
                      </div>
                    </div>
                  </div>
                  <span class="text-xs text-gray-500 dark:text-zinc-400 shrink-0">Full access</span>
                </div>

                <!-- General Access -->
                <div class="space-y-2.5">
                  <div class="text-xs font-medium text-gray-500 dark:text-zinc-400">General access</div>
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                      <div class="w-8 h-8 rounded-lg bg-gray-100 dark:bg-zinc-800 flex items-center justify-center text-gray-600 dark:text-zinc-300 shrink-0">
                        <!-- Globe when shared, Lock when private -->
                        <svg v-if="accessMode === 'link'" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                        </svg>
                        <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                      </div>

                      <select
                        :value="accessMode"
                        @change="onAccessChange($event)"
                        :disabled="submitting"
                        class="bg-transparent text-xs sm:text-sm font-medium text-gray-900 dark:text-white focus:outline-none cursor-pointer pr-2"
                      >
                        <option value="private" class="bg-white dark:bg-[#1e1e20]">Only you</option>
                        <option value="link" class="bg-white dark:bg-[#1e1e20]">Anyone with link</option>
                      </select>
                    </div>

                    <span v-if="accessMode === 'link'" class="text-xs text-gray-500 dark:text-zinc-400 shrink-0">
                      Can view
                    </span>
                  </div>

                  <p class="text-[11px] text-gray-500 dark:text-zinc-400 flex items-start gap-1.5 leading-relaxed">
                    <svg class="w-3.5 h-3.5 mt-0.5 shrink-0 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span v-if="accessMode === 'link'">
                      Anyone with the link can view selected items, export Markdown, or duplicate into their Memwyre.
                    </span>
                    <span v-else>
                      Private to you. Switch to "Anyone with link" to generate a shareable link.
                    </span>
                  </p>
                </div>

                <!-- Scan Error / Warning (only shown if triggered) -->
                <div v-if="scanFindings.length > 0" class="p-3 rounded-xl bg-gray-50 dark:bg-zinc-900/70 border border-gray-200 dark:border-zinc-700 space-y-1.5">
                  <div class="text-xs font-semibold text-red-600 dark:text-red-400">
                    {{ errorMsg }}
                  </div>
                  <ul class="text-[11px] text-gray-600 dark:text-zinc-400 list-disc pl-4 space-y-0.5">
                    <li v-for="(f, idx) in scanFindings" :key="idx">
                      {{ f.label }} ({{ f.masked_match }})
                    </li>
                  </ul>
                </div>
                <p v-else-if="errorMsg" class="text-xs text-red-600 dark:text-red-400">{{ errorMsg }}</p>

                <!-- Expandable Advanced / Select Items -->
                <div v-if="showAdvanced" class="pt-2 border-t border-gray-100 dark:border-zinc-800 space-y-3">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-medium text-gray-700 dark:text-zinc-300">
                      Included items ({{ totalSelected }} / {{ totalAvailable }})
                    </span>
                    <div class="flex gap-2.5">
                      <button @click="selectAll" class="text-[#1D9BF0] hover:underline cursor-pointer">All</button>
                      <button @click="clearAll" class="text-gray-500 hover:underline cursor-pointer">None</button>
                    </div>
                  </div>

                  <div class="max-h-44 overflow-y-auto border border-gray-200 dark:border-zinc-800 rounded-xl divide-y divide-gray-100 dark:divide-zinc-800/80">
                    <label v-for="m in items.memories" :key="`m-${m.id}`" class="flex items-center gap-2.5 px-3 py-2 hover:bg-gray-50 dark:hover:bg-zinc-900/50 cursor-pointer">
                      <input type="checkbox" :value="m.id" v-model="selectedMemoryIds" class="rounded border-gray-300 dark:border-zinc-700" />
                      <span class="text-xs text-gray-800 dark:text-zinc-200 truncate flex-1">{{ m.title }}</span>
                      <span class="text-[10px] text-gray-400 shrink-0">Memory</span>
                    </label>
                    <label v-for="d in items.documents" :key="`d-${d.id}`" class="flex items-center gap-2.5 px-3 py-2 hover:bg-gray-50 dark:hover:bg-zinc-900/50 cursor-pointer">
                      <input type="checkbox" :value="d.id" v-model="selectedDocumentIds" class="rounded border-gray-300 dark:border-zinc-700" />
                      <span class="text-xs text-gray-800 dark:text-zinc-200 truncate flex-1">{{ d.title }}</span>
                      <span class="text-[10px] text-gray-400 shrink-0">Doc</span>
                    </label>
                    <div v-if="totalAvailable === 0" class="p-3 text-center text-xs text-gray-400">
                      No items in this Space yet.
                    </div>
                  </div>

                  <div v-if="accessMode === 'link'" class="flex justify-end">
                    <button
                      @click="createOrUpdateShare(true)"
                      :disabled="submitting || totalSelected === 0"
                      class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1D9BF0] hover:bg-[#1A8CD8] disabled:opacity-50 text-white cursor-pointer"
                    >
                      {{ submitting ? 'Updating...' : 'Update shared snapshot' }}
                    </button>
                  </div>
                </div>
              </template>
            </div>

            <!-- Footer -->
            <div class="px-5 py-3 bg-gray-50/80 dark:bg-[#161618] border-t border-gray-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <button
                type="button"
                @click="showAdvanced = !showAdvanced"
                class="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-zinc-300 hover:text-gray-900 dark:hover:text-white cursor-pointer"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>{{ showAdvanced ? 'Hide items' : 'Advanced' }}</span>
              </button>

              <button
                type="button"
                @click="handleCopyLink"
                :disabled="submitting || loading || totalAvailable === 0"
                class="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-gray-50 dark:hover:bg-zinc-700/60 text-gray-800 dark:text-zinc-100 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <span>{{ copied ? 'Copied' : (submitting ? 'Working...' : 'Copy link') }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import {
  getPublishItems,
  getPublishStatus,
  publishSpace,
  revokePublishedSpace,
} from '../services/projects';

const props = defineProps({
  isOpen: Boolean,
  project: Object,
});

const emit = defineEmits(['close', 'published']);
const authStore = useAuthStore();

const loading = ref(false);
const submitting = ref(false);
const errorMsg = ref('');
const scanFindings = ref([]);
const status = ref(null);
const items = ref({ memories: [], documents: [] });
const selectedMemoryIds = ref([]);
const selectedDocumentIds = ref([]);
const showAdvanced = ref(false);
const copied = ref(false);

const ownerName = computed(() => authStore.user?.name || 'You');
const ownerEmail = computed(() => authStore.user?.email || '');
const ownerInitial = computed(() => (ownerName.value?.[0] || 'U').toUpperCase());

const accessMode = computed(() => (status.value?.published ? 'link' : 'private'));
const totalSelected = computed(() => selectedMemoryIds.value.length + selectedDocumentIds.value.length);
const totalAvailable = computed(() => items.value.memories.length + items.value.documents.length);

const originBase = computed(() => {
  if (typeof window !== 'undefined' && window.location.hostname.includes('memwyre.tech')) {
    return 'https://memwyre.tech';
  }
  return typeof window !== 'undefined' ? window.location.origin : 'https://memwyre.tech';
});

const publicUrl = computed(() => (status.value?.slug ? `${originBase.value}/p/${status.value.slug}` : ''));

const selectAll = () => {
  selectedMemoryIds.value = items.value.memories.map((m) => m.id);
  selectedDocumentIds.value = items.value.documents.map((d) => d.id);
};

const clearAll = () => {
  selectedMemoryIds.value = [];
  selectedDocumentIds.value = [];
};

watch(
  () => [props.isOpen, props.project?.id],
  async ([open, projId]) => {
    if (!open || !projId) return;
    errorMsg.value = '';
    scanFindings.value = [];
    showAdvanced.value = false;
    copied.value = false;
    loading.value = true;
    try {
      const [st, it] = await Promise.all([getPublishStatus(projId), getPublishItems(projId)]);
      status.value = st;
      items.value = it;
      selectAll();
    } catch (e) {
      errorMsg.value = e?.response?.data?.detail || 'Failed to load Space';
    } finally {
      loading.value = false;
    }
  },
  { immediate: true }
);

const createOrUpdateShare = async (overrideWarnings = true) => {
  if (totalSelected.value === 0) {
    errorMsg.value = 'Select at least one item in Advanced.';
    showAdvanced.value = true;
    return null;
  }
  errorMsg.value = '';
  scanFindings.value = [];
  submitting.value = true;
  try {
    const res = await publishSpace(props.project.id, {
      memory_ids: selectedMemoryIds.value,
      document_ids: selectedDocumentIds.value,
      title: props.project?.name || 'Shared Space',
      license: 'CC-BY-4.0',
      noindex: true,
      expires_in_days: null,
      override_warnings: overrideWarnings,
      acknowledge_rights: true,
    });
    status.value = {
      ...status.value,
      published: true,
      slug: res.slug,
      latest_version: res.version,
    };
    emit('published', res);
    return `${originBase.value}${res.public_path}`;
  } catch (e) {
    const detail = e?.response?.data?.detail;
    if (detail?.scan) {
      errorMsg.value = detail.message || 'Secrets detected — uncheck affected items in Advanced.';
      scanFindings.value = [...(detail.scan.blocking_findings || []), ...(detail.scan.warnings || [])];
      showAdvanced.value = true;
    } else {
      errorMsg.value = detail || 'Could not create share link.';
    }
    return null;
  } finally {
    submitting.value = false;
  }
};

const onAccessChange = async (event) => {
  const mode = event.target.value;
  if (mode === 'private') {
    if (!status.value?.published) return;
    submitting.value = true;
    errorMsg.value = '';
    try {
      await revokePublishedSpace(props.project.id);
      status.value = { ...status.value, published: false };
    } catch (e) {
      errorMsg.value = e?.response?.data?.detail || 'Failed to revoke link';
      event.target.value = accessMode.value;
    } finally {
      submitting.value = false;
    }
  } else {
    const url = await createOrUpdateShare(true);
    if (!url) {
      event.target.value = accessMode.value;
    }
  }
};

const handleCopyLink = async () => {
  let url = publicUrl.value;
  if (!status.value?.published) {
    url = await createOrUpdateShare(true);
  }
  if (url && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(url);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  }
};
</script>
