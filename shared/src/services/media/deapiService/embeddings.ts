/**
 * DeAPI text embeddings via v2 POST /embeddings (BGE-M3).
 */

import { isDeApiConfigured } from './apiConfig';
import { DEAPI_DEFAULTS } from './models';
import type { EmbeddingsParams } from './types';
import { runJobForText } from './v2Client';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:Embeddings');

/**
 * Generate embeddings for one or more input texts.
 * Returns one vector per input, in input order.
 */
export async function generateEmbeddingsWithDeApi(params: EmbeddingsParams): Promise<number[][]> {
  if (!isDeApiConfigured()) {
    throw new Error('DeAPI is not configured. Add DEAPI_API_KEY to your .env.local file.');
  }

  const inputs = Array.isArray(params.input) ? params.input : [params.input];
  if (inputs.length === 0) return [];

  const model = params.model ?? DEAPI_DEFAULTS.EMBEDDING_MODEL;
  log.info(`Embedding ${inputs.length} text(s) with ${model}`);

  const resultText = await runJobForText({
    directPath: '/embeddings',
    browserPath: '/api/deapi/proxy/embeddings',
    label: 'embeddings',
    body: { input: inputs, model },
  });

  // Result is JSON: either a bare array of vectors or an object wrapping one.
  const parsed: unknown = JSON.parse(resultText);
  const vectors = Array.isArray(parsed)
    ? parsed
    : (parsed as { embeddings?: unknown; data?: unknown }).embeddings
      ?? (parsed as { data?: unknown }).data;

  if (!Array.isArray(vectors)) {
    throw new Error('Unexpected embeddings result shape from DeAPI');
  }

  // Single-input responses may be a flat vector rather than a list of vectors.
  if (vectors.length > 0 && typeof vectors[0] === 'number') {
    return [vectors as number[]];
  }
  return vectors as number[][];
}
