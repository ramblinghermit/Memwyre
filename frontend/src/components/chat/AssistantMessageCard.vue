<template>
  <div class="flex justify-start my-2">
    <div class="max-w-[85%] min-w-0">
      <div class="bg-[#313131] text-[#ecece8] px-5 py-4 rounded-2xl rounded-tl-xs text-sm md:text-base leading-relaxed shadow-xs">
        <AgentProgressRail
          v-if="hasReasoningTrace"
          :steps="message.reasoningSteps || []"
          :turn-id="message.turnId || String(message.id || '')"
          :is-processing="Boolean(message.isStreaming)"
          :duration-ms="message.durationMs ?? null"
          :start-time="message.startTime ?? null"
          :waiting-for-first-step="Boolean(message.isStreaming && (!message.reasoningSteps || message.reasoningSteps.length === 0))"
          :expanded="isReasoningExpanded"
          @toggle="isReasoningExpanded = !isReasoningExpanded"
        />

        <ReasoningPanel :thinking-text="thinkingText" />

        <section v-if="answerText" :class="{ 'mb-4': keyPoints.length > 0 || actions.length > 0 }">
          <div
            @click="handleProseClick"
            class="prose prose-invert prose-sm max-w-none prose-headings:mb-2 prose-headings:text-[#ecece8] prose-p:my-2 prose-p:text-[#ecece8] prose-strong:text-white prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5 prose-li:text-[#ecece8] prose-pre:my-3 prose-pre:p-3 prose-pre:rounded-xl prose-pre:bg-[#202020] prose-code:text-[0.9em] prose-code:text-[#ecece8] prose-table:block prose-table:overflow-x-auto text-[#ecece8]"
            v-html="renderChatMarkdown(answerText, sourceRows)"
          ></div>
        </section>

        <section v-if="keyPoints.length > 0" class="mb-4">
          <p class="text-[11px] uppercase tracking-wider text-zinc-400 mb-2 font-semibold font-mono">Key Points</p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-[#ecece8]">
            <li v-for="(point, idx) in keyPoints.slice(0, 5)" :key="`kp-${idx}`">{{ point }}</li>
          </ul>
        </section>

        <section v-if="actions.length > 0" class="mb-4">
          <p class="text-[11px] uppercase tracking-wider text-zinc-400 mb-2 font-semibold font-mono">Actions</p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-[#ecece8]">
            <li v-for="(action, idx) in actions.slice(0, 5)" :key="`act-${idx}`">{{ action }}</li>
          </ul>
        </section>

      </div>

      <MessageActions v-if="!message.isStreaming && answerText" @copy="$emit('copy')" @feedback="(type) => $emit('feedback', type)" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import AgentProgressRail from './AgentProgressRail.vue';
import MessageActions from './MessageActions.vue';
import ReasoningPanel from './ReasoningPanel.vue';
import { splitChatContent, renderChatMarkdown } from '../../utils/chatMarkdown';

const props = defineProps({
  message: { type: Object, required: true },
});

const emit = defineEmits(['copy', 'feedback', 'open-source']);

const isReasoningExpanded = ref(false);

const hasReasoningTrace = computed(() =>
  Boolean(props.message?.isStreaming) ||
  (Array.isArray(props.message?.reasoningSteps) && props.message.reasoningSteps.length > 0)
);

const parsedContent = computed(() => splitChatContent(props.message?.content || ''));

const thinkingText = computed(() => {
  return parsedContent.value.reasoningText;
});

const answerText = computed(() => {
  return parsedContent.value.answerText;
});

const lines = computed(() =>
  answerText.value
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
);

const keyPoints = computed(() =>
  lines.value.filter((line) => /^([-*]|\d+\.)\s+/.test(line)).map((line) => line.replace(/^([-*]|\d+\.)\s+/, ''))
);

const actions = computed(() =>
  lines.value.filter((line) => /^(next|action|todo|should|try|consider)\b/i.test(line))
);

const sourceRows = computed(() => {
  const src = props.message?.sources;
  return Array.isArray(src) ? src : [];
});

const handleProseClick = (event) => {
  const btn = event.target.closest('[data-cite-index]');
  if (!btn) return;
  const idx = Number(btn.getAttribute('data-cite-index'));
  const src = sourceRows.value[idx];
  if (src) {
    emit('open-source', src);
  }
};
</script>
