export type OpdsErrorCode = 'CORS_OR_NETWORK' | 'HTTP_ERROR' | 'PARSE_ERROR';

export class OpdsError extends Error {
  readonly code: OpdsErrorCode;
  readonly status?: number;

  constructor(code: OpdsErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'OpdsError';
    this.code = code;
    this.status = status;
  }
}

export interface OpdsAcquisitionLink {
  href: string;
  mimeType: string;
  formatLabel: string;
  supported: boolean;
  title?: string;
}

export interface OpdsEntry {
  id: string;
  title: string;
  authors: string[];
  summary?: string;
  thumbnailUrl?: string;
  coverUrl?: string;
  navigationHref?: string;
  acquisitions: OpdsAcquisitionLink[];
  updated?: string;
}

export interface OpdsFeed {
  title: string;
  subtitle?: string;
  url: string;
  entries: OpdsEntry[];
  nextUrl?: string;
  prevUrl?: string;
  searchTemplate?: string;
  openSearchDescUrl?: string;
}

export interface OpdsRequestOptions {
  corsProxyUrl?: string;
  authHeader?: string;
  signal?: AbortSignal;
}

export interface OpdsDownloadResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
}
