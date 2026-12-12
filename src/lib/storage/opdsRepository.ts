import { STORES, txDelete, txGetAll, txPut } from './db';
import type { OpdsCatalogRecord } from './types';

function createCatalogId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `opds_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function listOpdsCatalogs(): Promise<OpdsCatalogRecord[]> {
  const items = await txGetAll<OpdsCatalogRecord>(STORES.OPDS_CATALOGS);
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveOpdsCatalog(
  input: Omit<OpdsCatalogRecord, 'id' | 'createdAt'> & { id?: string; createdAt?: number },
): Promise<OpdsCatalogRecord> {
  const record: OpdsCatalogRecord = {
    id: input.id ?? createCatalogId(),
    name: input.name.trim(),
    url: input.url.trim(),
    corsProxyUrl: input.corsProxyUrl?.trim() || undefined,
    authHeader: input.authHeader?.trim() || undefined,
    createdAt: input.createdAt ?? Date.now(),
  };
  await txPut<OpdsCatalogRecord>(STORES.OPDS_CATALOGS, record);
  return record;
}

export async function deleteOpdsCatalog(id: string): Promise<void> {
  await txDelete(STORES.OPDS_CATALOGS, id);
}
