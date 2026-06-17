/**
 * DeAPI cost estimation utilities
 */

import { DEAPI_DIRECT_BASE, isBrowser, API_KEY } from './config';
import { isDeApiConfigured } from './apiConfig';
import { mediaLogger } from '../../infrastructure/logger';
import type { CostEstimate } from './types';

const log = mediaLogger.child('DeAPI:Cost');

export const estimateBatchCost = (
  imageCount: number,
  videoCount: number,
  resolution: "16:9" | "9:16" | "1:1" = "16:9"
): CostEstimate => {
  const IMAGE_COST_BASE = 0.00136;
  const VIDEO_COST_BASE = 0.03;
  const resolutionMultiplier = resolution === "1:1" ? 1.2 : 1.0;

  const imageCost = imageCount * IMAGE_COST_BASE * resolutionMultiplier * 2;
  const videoCost = videoCount * VIDEO_COST_BASE * resolutionMultiplier;

  return {
    imageCount,
    videoCount,
    estimatedCostUSD: Math.round((imageCost + videoCost) * 1000) / 1000,
    breakdown: {
      images: Math.round(imageCost * 1000) / 1000,
      videos: Math.round(videoCost * 1000) / 1000,
    },
  };
};

/**
 * Fetch the current account balance via v2 GET /account/balance.
 * Returns null when the key is missing or the request fails (non-fatal).
 */
export const checkCredits = async (
  minimumRequired: number = 0.05,
): Promise<{ available: number; sufficient: boolean } | null> => {
  if (!isDeApiConfigured()) return null;

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    let endpoint: string;
    if (isBrowser) {
      endpoint = '/api/deapi/proxy/account/balance';
    } else {
      endpoint = `${DEAPI_DIRECT_BASE}/account/balance`;
      headers.Authorization = `Bearer ${API_KEY}`;
    }

    const response = await fetch(endpoint, { headers });
    if (!response.ok) {
      log.warn(`Balance check failed (${response.status})`);
      return null;
    }

    const raw = await response.json();
    const balance = typeof raw.balance === 'number' ? raw.balance : raw.data?.balance;
    if (typeof balance !== 'number') {
      log.warn('Unexpected balance response shape');
      return null;
    }

    return { available: balance, sufficient: balance >= minimumRequired };
  } catch (error) {
    log.warn('Balance check error (non-fatal)', error);
    return null;
  }
};
