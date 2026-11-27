<template>
  <section v-if="citations && citations.length > 0" class="mt-3 pt-3 border-t border-white/10">
    <div class="text-[11px] font-mono text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
      <svg class="w-3 h-3 text-zinc-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      <span class="text-zinc-300 font-semibold">Sources ({{ citations.length }})</span>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <button
        v-for="(source, idx) in citations"
        :key="`cite-${source.id || idx}`"
        type="button"
        :title="source.content || source.title"
        @click="$emit('open-source', source)"
        class="flex items-start gap-2.5 p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/25 transition-colors group text-left cursor-pointer"
      >
        <span class="flex-shrink-0 w-4 h-4 rounded bg-white/10 text-zinc-300 text-[10px] font-mono flex items-center justify-center font-medium mt-0.5">
          {{ idx + 1 }}
        </span>
        <div class="flex-1 min-w-0">
          <div class="text-xs font-medium text-zinc-200 group-hover:text-white truncate leading-snug">
            {{ source.title || source.id || 'Untitled Source' }}
          </div>
          <div class="text-[10px] text-zinc-400 truncate mt-0.5">
            {{ sourceSubtitle(source) }}
          </div>
        </div>
      </button>
    </div>
  </section>
</template>

<script setup>
defineProps({
  citations: {
    type: Array,
    default: () => [],
  },
});

defineEmits(['open-source']);

function sourceSubtitle(source) {
  const kind = source?.metadata?.type || (source?.metadata?.document_id ? 'Document' : 'Memory');
  const snippet = (source?.content || '').replace(/\s+/g, ' ').trim();
  if (!snippet) return kind;
  return `${kind} · ${snippet.slice(0, 56)}${snippet.length > 56 ? '…' : ''}`;
}
</script>
