/**
 * Shared v2 request helpers: submit a job (multipart or JSON), resolve it via
 * /jobs polling, and download binary results. Used by the capability modules
 * (music, transcription, embeddings, image/video utilities).
 */

import {
  DEAPI_DIRECT_BASE,
  isBrowser,
  API_KEY,
  pollJob,
  withExponentialBackoff,
  deapiGlobalLimiter,
  DeApiPayloadError,
  DeApiRateLimitError,
} from './config';
import type { DeApiResponse } from './types';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:V2');

async function parseErrorResponse(response: Response, label: string): Promise<Error> {
  const errText = await response.text();
  let errorMessage = `DeAPI ${label} request failed (${response.status})`;
  try {
    const errJson = JSON.parse(errText);
    if (errJson.message) errorMessage = `DeAPI ${label}: ${errJson.message}`;
    else if (errJson.error) errorMessage = `DeAPI ${label}: ${errJson.error}`;
  } catch {
    if (errText) errorMessage = `DeAPI ${label}: ${errText.substring(0, 200)}`;
  }
  if (response.status === 422) return new DeApiPayloadError(errorMessage);
  if (response.status === 429) return new DeApiRateLimitError(errorMessage);
  return new Error(errorMessage);
}

export interface SubmitJobOptions {
  /** v2 path relative to https://api.deapi.ai/api/v2, e.g. '/audio/music'. */
  directPath: string;
  /** Server route the browser posts to, e.g. '/api/deapi/music'. */
  browserPath: string;
  /** Human-readable label for error messages. */
  label: string;
  body: FormData | Record<string, unknown>;
  timeoutMs?: number;
}

/**
 * Submit a v2 job and return the initial response payload (request_id or an
 * immediately-available result).
 */
export async function submitJob(options: SubmitJobOptions): Promise<DeApiResponse> {
  const { directPath, browserPath, label, body, timeoutMs = 60_000 } = options;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;

  const rawData = await withExponentialBackoff(async () => {
    await deapiGlobalLimiter.waitForSlot();

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (!isForm) headers['Content-Type'] = 'application/json';

    let endpoint: string;
    if (isBrowser) {
      endpoint = browserPath;
    } else {
      endpoint = `${DEAPI_DIRECT_BASE}${directPath}`;
      headers.Authorization = `Bearer ${API_KEY}`;
      headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AISoulStudio/1.0';
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: isForm ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw await parseErrorResponse(response, label);
    }

    return response.json();
  });

  return (rawData.data || rawData) as DeApiResponse;
}

/**
 * Resolve a submitted job to its final payload — polls /jobs/{id} when the
 * submission returned only a request_id.
 */
export async function resolveJob(
  initial: DeApiResponse,
  label: string,
  onProgress?: (progress: number, preview?: string) => void,
): Promise<DeApiResponse> {
  if (initial.status === 'error') {
    throw new Error(initial.error || `${label} failed at provider`);
  }
  if (initial.result_url || initial.result !== undefined && initial.result !== null) {
    return initial;
  }
  if (initial.request_id) {
    log.info(`Polling ${label} job: ${initial.request_id}`);
    return pollJob(initial.request_id, onProgress);
  }
  throw new Error(`No request_id or result received from DeAPI ${label}`);
}

/** Submit a job and return its text result (transcription, OCR, embeddings). */
export async function runJobForText(options: SubmitJobOptions): Promise<string> {
  const initial = await submitJob(options);
  const final = await resolveJob(initial, options.label);
  if (final.result !== undefined && final.result !== null) return final.result;
  if (final.result_url) {
    // Some text jobs deliver the payload as a downloadable file instead.
    const resp = await fetch(final.result_url);
    if (!resp.ok) throw new Error(`Failed to download ${options.label} result: ${resp.status}`);
    return resp.text();
  }
  throw new Error(`DeAPI ${options.label} job completed without a result`);
}

/** Submit a job and download its binary result as a Blob. */
export async function runJobForBlob(
  options: SubmitJobOptions,
  onProgress?: (progress: number, preview?: string) => void,
): Promise<Blob> {
  const initial = await submitJob(options);
  const final = await resolveJob(initial, options.label, onProgress);
  if (!final.result_url) {
    throw new Error(`DeAPI ${options.label} job completed without a result file`);
  }
  return withExponentialBackoff(async () => {
    const resp = await fetch(final.result_url!, { signal: AbortSignal.timeout(120_000) });
    if (!resp.ok) throw new Error(`Failed to download ${options.label} result: ${resp.status}`);
    return resp.blob();
  }, { maxRetries: 3, initialDelayMs: 1000 });
}

/** Convert a Blob to a base64 data URL (browser and Node). */
export async function blobToDataUrl(blob: Blob, fallbackMime: string): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Failed to convert result to base64'));
      reader.readAsDataURL(blob);
    });
  }
  const buffer = Buffer.from(await blob.arrayBuffer());
  return `data:${blob.type || fallbackMime};base64,${buffer.toString('base64')}`;
}
