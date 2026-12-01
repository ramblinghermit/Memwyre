<template>
  <div class="reasoning-container select-none text-xs mb-2">
    <!-- Minimalist Reasoning Disclosure Header (ported from minimi Scratchpad.vue) -->
    <button
      type="button"
      @click="$emit('toggle')"
      class="inline-flex items-center gap-2 py-1 px-2 -ml-1 rounded-lg font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 transition-all cursor-pointer group max-w-full"
      :title="expanded ? 'Collapse reasoning trace' : 'Expand reasoning trace'"
    >
      <span class="flex items-center justify-center text-zinc-400 group-hover:text-zinc-200 transition-colors flex-shrink-0">
        <CatProgressLoader v-if="isProcessing" />
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="opacity-80">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
        </svg>
      </span>

      <span class="inline-flex items-center gap-1.5 min-w-0">
        <template v-if="isProcessing">
          <span class="truncate font-medium text-zinc-200 max-w-[260px] sm:max-w-md">
            {{ waitingForFirstStep ? 'Connecting to agent...' : currentStepLabel }}
          </span>
          <span class="text-zinc-500 font-mono text-[11px] font-normal flex-shrink-0">
            • {{ elapsedSeconds }}s
          </span>
        </template>
        <template v-else>
          <span class="font-medium text-zinc-300">
            Thought for {{ finalSeconds }}s
          </span>
        </template>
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
        class="text-zinc-500 transition-transform duration-200 group-hover:text-zinc-300 flex-shrink-0 ml-0.5"
        :class="{ 'rotate-180': expanded }"
      >
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>

    <!-- Collapsible Trace Steps List (Closed by default; opens on click) -->
    <div
      v-if="expanded && steps.length > 0"
      class="mt-1.5 pl-3.5 border-l-2 border-zinc-700/80 space-y-1.5 max-h-60 overflow-y-auto"
    >
      <div
        v-for="(step, idx) in steps"
        :key="`${turnId}-${step.step}-${idx}`"
        class="text-xs leading-relaxed transition-opacity break-words flex items-start gap-1.5"
        :class="idx === steps.length - 1 ? 'text-zinc-200 font-medium' : 'text-zinc-400'"
      >
        <span class="text-zinc-600 select-none">•</span>
        <span class="flex-1">
          {{ step.label }}
          <span v-if="metaText(step.meta)" class="text-[10px] text-zinc-500 font-mono ml-1">
            ({{ metaText(step.meta) }})
          </span>
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import CatProgressLoader from './CatProgressLoader.vue';

const props = defineProps({
  steps: { type: Array, default: () => [] },
  expanded: { type: Boolean, default: false },
  turnId: { type: String, default: '' },
  waitingForFirstStep: { type: Boolean, default: false },
  isProcessing: { type: Boolean, default: true },
  durationMs: { type: Number, default: null },
  startTime: { type: Number, default: null },
});

defineEmits(['toggle']);

const elapsedSeconds = ref(0);
let timer = null;

const stopTimer = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};

const startTimer = () => {
  stopTimer();
  const origin = props.startTime || Date.now();
  elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - origin) / 1000));
  timer = setInterval(() => {
    elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - origin) / 1000));
  }, 500);
};

onMounted(() => {
  if (props.isProcessing) {
    startTimer();
  }
});

watch(
  () => props.isProcessing,
  (active) => {
    if (active) {
      startTimer();
    } else {
      stopTimer();
    }
  }
);

onUnmounted(stopTimer);

const finalSeconds = computed(() => {
  if (typeof props.durationMs === 'number' && props.durationMs >= 0) {
    return Math.max(1, Math.round(props.durationMs / 1000));
  }
  return Math.max(1, elapsedSeconds.value);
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
