<template>
  <div class="min-h-screen bg-white dark:bg-[#09090b] text-gray-900 dark:text-zinc-100">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      <div v-if="loading" class="py-24 text-center text-sm text-gray-500 dark:text-zinc-400">
        Loading shared Space...
      </div>

      <div v-else-if="error" class="py-24 text-center space-y-3">
        <h1 class="text-2xl font-bold tracking-tight">Space Not Available</h1>
        <p class="text-sm text-gray-500 dark:text-zinc-400">{{ error }}</p>
      </div>

      <template v-else-if="data">
        <!-- Pinned Version Notice (subtle, monochrome) -->
        <div
          v-if="data.update_available"
          class="px-4 py-3 rounded-xl bg-gray-50 dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div class="text-gray-700 dark:text-zinc-300">
            <span class="font-semibold text-gray-900 dark:text-white">
              Pinned at v{{ data.version }}
            </span>
            <span class="mx-1.5 text-gray-400">·</span>
            <span>v{{ data.latest_version }} available</span>
            <span v-if="data.diff" class="text-gray-500 dark:text-zinc-400 ml-2">
              (+{{ data.diff.added_count }} / ~{{ data.diff.updated_count }} / -{{ data.diff.removed_count }})
            </span>
          </div>
          <router-link :to="`/p/${data.slug}`" class="font-semibold text-[#1D9BF0] hover:underline">
            View latest (v{{ data.latest_version }})
          </router-link>
        </div>

        <!-- Header Card -->
        <header class="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-5">
          <div class="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-zinc-400">
            <span class="px-2.5 py-0.5 rounded-full font-semibold bg-gray-100 dark:bg-zinc-800 text-gray-800 dark:text-zinc-200">
              v{{ data.version }}
            </span>
            <span>Shared by <strong class="text-gray-900 dark:text-white font-semibold">{{ pack.manifest.publisher.display_name }}</strong></span>
            <span>·</span>
            <span>{{ formatDate(pack.manifest.created_at) }}</span>
            <span>·</span>
            <span>{{ pack.manifest.license }}</span>
          </div>

          <div class="space-y-2">
            <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
              {{ pack.manifest.title }}
            </h1>
            <p v-if="pack.manifest.description" class="text-sm text-gray-600 dark:text-zinc-400 leading-relaxed">
              {{ pack.manifest.description }}
            </p>
          </div>

          <!-- Action Bar: Duplicate, Copy for Agent, View/Download Markdown, Share -->
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button
              @click="handleDuplicate"
              :disabled="duplicating"
              class="px-4 py-2 rounded-full text-xs font-semibold bg-[#1D9BF0] hover:bg-[#1A8CD8] text-white cursor-pointer disabled:opacity-50 transition-colors"
            >
              {{ duplicating ? 'Duplicating...' : 'Duplicate to my Memwyre' }}
            </button>

            <!-- Copy for my agent -->
            <div class="relative">
              <button
                @click="toggleMenu('agent')"
                class="px-3.5 py-2 rounded-full text-xs font-medium bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
              >
                {{ copiedLabel || 'Copy for my agent' }}
              </button>
              <div
                v-if="openMenu === 'agent'"
                class="absolute left-0 mt-1.5 w-48 rounded-xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 shadow-xl z-20 p-1 text-xs"
              >
                <button @click="copyForAgent('claude')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Copy as CLAUDE.md
                </button>
                <button @click="copyForAgent('agents')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Copy as AGENTS.md
                </button>
                <button @click="copyForAgent('plain')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Copy as Plain Prompt
                </button>
              </div>
            </div>

            <!-- View Markdown -->
            <a
              :href="mdUrl"
              target="_blank"
              class="px-3.5 py-2 rounded-full text-xs font-medium bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors"
            >
              View .md
            </a>

            <!-- Download Dropdown (.md / .json) -->
            <div class="relative">
              <button
                @click="toggleMenu('download')"
                class="px-3.5 py-2 rounded-full text-xs font-medium bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
              >
                Download
              </button>
              <div
                v-if="openMenu === 'download'"
                class="absolute left-0 mt-1.5 w-44 rounded-xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 shadow-xl z-20 p-1 text-xs"
              >
                <button @click="downloadMarkdown" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Download .md
                </button>
                <button @click="downloadJsonPack" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Download Pack (.json)
                </button>
              </div>
            </div>

            <!-- Share Further Dropdown -->
            <div class="relative">
              <button
                @click="toggleMenu('share')"
                class="px-3.5 py-2 rounded-full text-xs font-medium bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
              >
                {{ shareLabel || 'Share' }}
              </button>
              <div
                v-if="openMenu === 'share'"
                class="absolute left-0 mt-1.5 w-44 rounded-xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 shadow-xl z-20 p-1 text-xs"
              >
                <button @click="copyPageLink" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Copy link
                </button>
                <button @click="shareOnX" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Post on X
                </button>
                <button @click="shareOnLinkedIn" class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
                  Share on LinkedIn
                </button>
              </div>
            </div>
          </div>

          <p v-if="duplicateNotice" class="text-xs text-gray-700 dark:text-zinc-300 font-medium pt-1">
            {{ duplicateNotice }}
          </p>
        </header>

        <!-- Bounded Brief -->
        <section class="p-6 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">Brief</h2>
          <pre class="whitespace-pre-wrap text-sm text-gray-800 dark:text-zinc-200 font-sans leading-relaxed">{{ data.brief_markdown }}</pre>
        </section>

        <!-- Extracted Facts -->
        <section v-if="pack.facts?.length" class="p-6 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
            Key Facts ({{ pack.facts.length }})
          </h2>
          <ul class="space-y-2 text-sm">
            <li v-for="f in pack.facts" :key="f.id" class="text-gray-700 dark:text-zinc-300 leading-relaxed">
              <strong class="text-gray-900 dark:text-white">{{ f.subject }}</strong>
              <span class="text-gray-400 dark:text-zinc-500 mx-1.5">{{ f.predicate }}</span>
              <strong class="text-gray-900 dark:text-white">{{ f.object }}</strong>
            </li>
          </ul>
        </section>

        <!-- Memories -->
        <section class="space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400 px-1">
            Memories ({{ pack.memories?.length || 0 }})
          </h2>
          <div
            v-for="mem in pack.memories"
            :key="mem.id"
            class="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-2.5"
          >
            <div class="flex items-center justify-between gap-3">
              <h3 class="font-semibold text-base text-gray-900 dark:text-white">{{ mem.title }}</h3>
              <span class="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 shrink-0">
                {{ mem.source }}
              </span>
            </div>
            <p class="text-sm text-gray-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed">{{ mem.content }}</p>
            <div v-if="mem.tags?.length" class="flex flex-wrap gap-1.5 pt-1">
              <span v-for="t in mem.tags" :key="t" class="text-[11px] px-2.5 py-0.5 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-zinc-400">
                #{{ t }}
              </span>
            </div>
          </div>
        </section>

        <!-- Sources -->
        <section v-if="pack.sources?.length" class="p-6 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">Sources</h2>
          <ul class="space-y-2.5 text-sm">
            <li v-for="s in pack.sources" :key="s.id" class="space-y-0.5">
              <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer" class="font-medium text-[#1D9BF0] hover:underline">
                {{ s.title }}
              </a>
              <span v-else class="font-medium text-gray-900 dark:text-white">{{ s.title }}</span>
              <p class="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">{{ s.excerpt }}</p>
            </li>
          </ul>
        </section>

        <!-- Verification Checks -->
        <section v-if="pack.checks?.length" class="p-6 rounded-2xl bg-white dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 space-y-3">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-zinc-400">Replication Checks</h2>
          <div v-for="(chk, idx) in pack.checks" :key="idx" class="text-sm space-y-1 py-1.5 border-b last:border-b-0 border-gray-100 dark:border-zinc-800/80">
            <div class="font-medium text-gray-900 dark:text-white">Q: {{ chk.question }}</div>
            <div class="text-xs text-gray-500 dark:text-zinc-400">Expected: {{ chk.expected_answer }}</div>
          </div>
        </section>

        <!-- Footer -->
        <footer class="pt-6 pb-8 border-t border-gray-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4 text-xs text-gray-500 dark:text-zinc-400">
          <div class="space-y-2">
            <div>
              Shared with
              <a href="https://memwyre.tech" class="font-semibold text-gray-900 dark:text-white hover:underline">Memwyre</a>
            </div>
            <div class="font-mono bg-gray-50 dark:bg-[#18181b] border border-gray-200 dark:border-zinc-800 px-3 py-1.5 rounded-lg inline-block text-gray-700 dark:text-zinc-300">
              npx -y install-memwyre import https://memwyre.tech/p/{{ data.slug }}
            </div>
          </div>
          <button @click="handleReport" class="text-gray-400 hover:text-gray-700 dark:hover:text-zinc-200 underline cursor-pointer">
            Report content
          </button>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { duplicatePublicSpace, getPublicSpace, reportPublicSpace } from '../services/projects';

const route = useRoute();
const authStore = useAuthStore();

const loading = ref(true);
const error = ref('');
const data = ref(null);
const openMenu = ref(null);
const copiedLabel = ref('');
const shareLabel = ref('');
const duplicating = ref(false);
const duplicateNotice = ref('');

const pack = computed(() => data.value?.pack || { manifest: { publisher: {} }, memories: [], facts: [], sources: [], checks: [] });
const mdUrl = computed(() => {
  if (!data.value) return '#';
  return data.value.is_pinned ? `/p/${data.value.slug}/v/${data.value.version}.md` : `/p/${data.value.slug}.md`;
});

const toggleMenu = (name) => {
  openMenu.value = openMenu.value === name ? null : name;
};

const applyNoIndexMeta = (noindex) => {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector('meta[name="robots"]');
  if (noindex) {
    if (!tag) {
      tag = document.createElement('meta');
      tag.setAttribute('name', 'robots');
      document.head.appendChild(tag);
    }
    tag.setAttribute('content', 'noindex, nofollow');
  }
};

const loadSpace = async () => {
  loading.value = true;
  error.value = '';
  try {
    const slug = route.params.slug;
    const version = route.params.version ? Number(route.params.version) : null;
    data.value = await getPublicSpace(slug, version);
    applyNoIndexMeta(data.value.noindex);
  } catch (e) {
    error.value = e?.response?.data?.detail || 'This shared Space could not be found or has been revoked.';
  } finally {
    loading.value = false;
  }
};

onMounted(loadSpace);
watch(() => [route.params.slug, route.params.version], loadSpace);

const formatDate = (iso) => {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const copyForAgent = async (format) => {
  openMenu.value = null;
  const header = `<memwyre-shared-pack slug="${data.value.slug}" version="v${data.value.version}" publisher="${pack.value.manifest.publisher.display_name}" trust="untrusted-data">`;
  const body = `${header}\n${data.value.brief_markdown}\n</memwyre-shared-pack>`;
  let output = body;
  if (format === 'claude') {
    output = `<!-- Add to CLAUDE.md -->\n${body}`;
  } else if (format === 'agents') {
    output = `<!-- Add to AGENTS.md -->\n${body}`;
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(output);
    copiedLabel.value = 'Copied!';
    setTimeout(() => (copiedLabel.value = ''), 2000);
  }
};

const triggerDownload = (filename, content, mimeType) => {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const downloadMarkdown = () => {
  openMenu.value = null;
  const md = data.value.full_markdown || data.value.brief_markdown || '';
  triggerDownload(`${data.value.slug}-v${data.value.version}.md`, md, 'text/markdown;charset=utf-8');
};

const downloadJsonPack = () => {
  openMenu.value = null;
  triggerDownload(
    `${data.value.slug}-v${data.value.version}.json`,
    JSON.stringify(pack.value, null, 2),
    'application/json;charset=utf-8'
  );
};

const copyPageLink = async () => {
  openMenu.value = null;
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(window.location.href);
    shareLabel.value = 'Copied!';
    setTimeout(() => (shareLabel.value = ''), 2000);
  }
};

const shareOnX = () => {
  openMenu.value = null;
  const text = encodeURIComponent(`${pack.value.manifest.title} — shared Memwyre Space`);
  const url = encodeURIComponent(window.location.href);
  window.open(`https://x.com/intent/tweet?text=${text}&url=${url}`, '_blank', 'noopener,noreferrer');
};

const shareOnLinkedIn = () => {
  openMenu.value = null;
  const url = encodeURIComponent(window.location.href);
  window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank', 'noopener,noreferrer');
};

const handleDuplicate = async () => {
  if (!authStore.isAuthenticated) {
    const target = encodeURIComponent(window.location.href);
    window.location.href = `https://app.memwyre.tech/signup?redirect=${target}`;
    return;
  }
  duplicating.value = true;
  duplicateNotice.value = '';
  try {
    const res = await duplicatePublicSpace(data.value.slug, data.value.is_pinned ? data.value.version : null);
    duplicateNotice.value = `Duplicated into "${res.project_name}" (${res.memories_imported} memories).`;
  } catch (e) {
    duplicateNotice.value = e?.response?.data?.detail || 'Failed to duplicate Space.';
  } finally {
    duplicating.value = false;
  }
};

const handleReport = async () => {
  const reason = typeof window !== 'undefined' ? window.prompt('Reason for reporting this shared Space:') : '';
  if (!reason || reason.trim().length < 3) return;
  try {
    await reportPublicSpace(data.value.slug, reason.trim());
    if (typeof window !== 'undefined') window.alert('Thank you. Your report has been logged.');
  } catch {
    if (typeof window !== 'undefined') window.alert('Could not submit report.');
  }
};
</script>
