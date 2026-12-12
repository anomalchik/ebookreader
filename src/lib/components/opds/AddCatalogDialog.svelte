<script lang="ts">
  import Icon from '$lib/components/ui/Icon.svelte';
  import { buildBasicAuthHeader } from '$lib/core/opds/opdsClient';
  import { t } from '$lib/i18n/index.svelte';
  import type { OpdsCatalogRecord } from '$lib/storage/types';

  interface Props {
    open: boolean;
    editing: OpdsCatalogRecord | null;
    onClose: () => void;
    onSave: (data: {
      id?: string;
      createdAt?: number;
      name: string;
      url: string;
      corsProxyUrl?: string;
      authHeader?: string;
    }) => void;
  }

  let { open, editing, onClose, onSave }: Props = $props();

  let name = $state('');
  let url = $state('');
  let corsProxyUrl = $state('');
  let username = $state('');
  let password = $state('');

  $effect(() => {
    if (open) {
      name = editing?.name ?? '';
      url = editing?.url ?? '';
      corsProxyUrl = editing?.corsProxyUrl ?? '';
      username = '';
      password = '';
    }
  });

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName || !trimmedUrl) return;

    const authHeader =
      username.trim() || password
        ? buildBasicAuthHeader(username.trim(), password)
        : editing?.authHeader;

    onSave({
      id: editing?.id,
      createdAt: editing?.createdAt,
      name: trimmedName,
      url: trimmedUrl,
      corsProxyUrl: corsProxyUrl.trim() || undefined,
      authHeader,
    });
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label={t('pwa.close')}
      onclick={onClose}
      class="fixed inset-0 bg-black/50 backdrop-blur-xs"
    ></button>

    <div
      role="dialog"
      aria-modal="true"
      aria-label={editing ? t('opds.editCatalog') : t('opds.addCatalog')}
      class="relative z-10 max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-6 text-[var(--ui-text)] shadow-2xl"
    >
      <div class="mb-4 flex items-center justify-between">
        <h2 class="text-lg font-semibold">
          {editing ? t('opds.editCatalog') : t('opds.addCatalog')}
        </h2>
        <button
          type="button"
          onclick={onClose}
          aria-label={t('pwa.close')}
          class="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ui-text-muted)] hover:bg-[var(--ui-surface-elevated)] hover:text-[var(--ui-text)]"
        >
          <Icon name="x" class="h-4 w-4" />
        </button>
      </div>

      <form onsubmit={handleSubmit} class="space-y-4">
        <div class="space-y-1.5">
          <label for="opds-name" class="block text-xs font-medium text-[var(--ui-text-muted)]">
            {t('opds.catalogName')}
          </label>
          <input
            id="opds-name"
            type="text"
            required
            bind:value={name}
            placeholder={t('opds.catalogNamePlaceholder')}
            class="h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3.5 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
          />
        </div>

        <div class="space-y-1.5">
          <label for="opds-url" class="block text-xs font-medium text-[var(--ui-text-muted)]">
            {t('opds.catalogUrl')}
          </label>
          <input
            id="opds-url"
            type="url"
            required
            bind:value={url}
            placeholder={t('opds.catalogUrlPlaceholder')}
            class="h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3.5 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
          />
        </div>

        <div class="space-y-1.5">
          <label for="opds-proxy" class="block text-xs font-medium text-[var(--ui-text-muted)]">
            {t('opds.corsProxy')}
          </label>
          <input
            id="opds-proxy"
            type="url"
            bind:value={corsProxyUrl}
            placeholder={t('opds.corsProxyPlaceholder')}
            class="h-11 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3.5 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
          />
          <p class="text-[11px] leading-relaxed text-[var(--ui-text-muted)]">
            {t('opds.corsProxyHint')}
          </p>
        </div>

        <details class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)]/60 p-3">
          <summary class="cursor-pointer text-xs font-medium text-[var(--ui-text-muted)]">
            {t('opds.authSection')}
          </summary>
          <div class="mt-3 grid grid-cols-2 gap-2.5">
            <input
              type="text"
              bind:value={username}
              placeholder={t('opds.username')}
              autocomplete="username"
              class="h-10 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
            />
            <input
              type="password"
              bind:value={password}
              placeholder={t('opds.password')}
              autocomplete="current-password"
              class="h-10 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
            />
          </div>
        </details>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onclick={onClose}
            class="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-elevated)] px-4 py-2 text-sm font-medium text-[var(--ui-text)]"
          >
            {t('library.cancel')}
          </button>
          <button
            type="submit"
            class="rounded-xl bg-[var(--ui-accent)] px-5 py-2 text-sm font-medium text-white transition hover:bg-[var(--ui-accent-hover)]"
          >
            {t('opds.save')}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
