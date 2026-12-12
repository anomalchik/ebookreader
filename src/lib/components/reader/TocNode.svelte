<script lang="ts">
  import type { TocItem } from '$lib/core/book/types';
  import TocNode from './TocNode.svelte';

  interface Props {
    items: TocItem[];
    currentChapterIndex: number;
    depth?: number;
    onSelect: (item: TocItem) => void;
  }

  let { items, currentChapterIndex, depth = 0, onSelect }: Props = $props();
</script>

<ul class="space-y-0.5">
  {#each items as item (item.id)}
    {@const isActive = item.chapterIndex === currentChapterIndex && !item.anchor}
    <li>
      <button
        type="button"
        onclick={() => onSelect(item)}
        style="padding-left: {12 + depth * 16}px;"
        class="flex w-full items-center rounded-xl py-2.5 pr-3 text-left text-sm transition {isActive
          ? 'bg-[var(--page-selection)] font-semibold text-[var(--page-accent)]'
          : 'text-[var(--page-text)] hover:bg-[var(--page-chrome-surface)]'}"
      >
        <span class="line-clamp-2 leading-snug">{item.title}</span>
      </button>

      {#if item.children.length > 0}
        <TocNode
          items={item.children}
          {currentChapterIndex}
          depth={depth + 1}
          {onSelect}
        />
      {/if}
    </li>
  {/each}
</ul>
