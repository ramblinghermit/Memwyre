<template>
  <div class="flex justify-start my-1.5">
    <div class="max-w-[85%] min-w-0">
      <div class="reasoning-container select-none text-xs my-1">
        <!-- Minimalist Reasoning Disclosure Header (ported from minimi Scratchpad.vue) -->
        <button
          type="button"
          @click="$emit('toggle')"
          class="inline-flex items-center gap-2 py-1 px-2.5 -ml-1 rounded-lg font-medium text-gray-500 dark:text-zinc-400 hover:text-gray-900 dark:hover:text-zinc-200 hover:bg-gray-100/70 dark:hover:bg-zinc-800/50 transition-all cursor-pointer group max-w-full"
          :title="expanded ? 'Collapse reasoning trace' : 'Expand full reasoning trace'"
        >
          <span class="flex items-center justify-center text-gray-400 dark:text-zinc-500 group-hover:text-gray-600 dark:group-hover:text-zinc-300 transition-colors flex-shrink-0">
            <CatProgressLoader />
          </span>

          <span class="inline-flex items-center gap-1.5 min-w-0">
            <span class="truncate font-medium text-gray-800 dark:text-zinc-200 max-w-[260px] sm:max-w-md">
              {{ waitingForFirstStep ? 'Connecting to agent...' : currentStepLabel }}
            </span>
            <span class="text-gray-400 dark:text-zinc-500 font-mono text-[11px] font-normal flex-shrink-0">
              • {{ elapsedSeconds }}s
            </span>
          </span>

          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="text-gray-400 dark:text-zinc-500 transition-transform duration-200 group-hover:text-gray-600 dark:group-hover:text-zinc-300 flex-shrink-0 ml-0.5"
            :class="{ 'rotate-180': expanded }"
          >
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>

        <!-- Collapsible Trace Steps List (Closed by default; opens on click) -->
        <div
          v-if="expanded && steps.length > 0"
          class="mt-2 pl-3.5 border-l-2 border-gray-200/90 dark:border-zinc-800 space-y-1.5 max-h-60 overflow-y-auto"
        >
          <div
            v-for="(step, idx) in steps"
            :key="`${turnId}-${step.step}-${idx}`"
            class="text-xs leading-relaxed transition-opacity break-words flex items-start gap-1.5"
            :class="idx === steps.length - 1 ? 'text-gray-900 dark:text-zinc-200 font-medium' : 'text-gray-500 dark:text-zinc-400'"
          >
            <span class="text-gray-300 dark:text-zinc-600 select-none">•</span>
            <span class="flex-1">
              {{ step.label }}
              <span v-if="metaText(step.meta)" class="text-[10px] text-gray-400 dark:text-zinc-500 font-mono ml-1">
                ({{ metaText(step.meta) }})
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue';
import CatProgressLoader from './CatProgressLoader.vue';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  expanded: { type: Boolean, default: false },
  turnId: { type: String, default: '' },
  waitingForFirstStep: { type: Boolean, default: false },
});

defineEmits(['toggle']);

const elapsedSeconds = ref(0);
let timer = null;
const startedAt = Date.now();

onMounted(() => {
  timer = setInterval(() => {
    elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  }, 500);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const latestStep = computed(() => {
  if (!props.steps.length) return null;
  const active = props.steps.find((s) => s.status === 'active');
  return active || props.steps[props.steps.length - 1];
});

const currentStepLabel = computed(() => {
  if (!latestStep.value) return 'Thinking...';
  const meta = metaText(latestStep.value.meta);
  return meta ? `${latestStep.value.label} (${meta})` : latestStep.value.label;
});

const metaText = (meta) => {
  if (!meta || typeof meta !== 'object') return '';
  if (typeof meta.result_count === 'number') return `${meta.result_count} found`;
  if (typeof meta.source_count === 'number') return `${meta.source_count} sources`;
  if (meta.query) return `"${meta.query}"`;
  return '';
};
</script>
