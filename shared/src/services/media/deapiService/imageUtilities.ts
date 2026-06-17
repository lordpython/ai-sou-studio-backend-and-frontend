/**
 * DeAPI image utilities via v2: OCR (/images/ocr) and upscaling
 * (/images/upscales). Background removal lives in styleProcessing.ts.
 */

import { base64ToBlob } from './config';
import { isDeApiConfigured } from './apiConfig';
import { DEAPI_DEFAULTS } from './models';
import { runJobForText, runJobForBlob, blobToDataUrl } from './v2Client';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:ImageUtil');

function assertConfigured(): void {
  if (!isDeApiConfigured()) {
    throw new Error('DeAPI is not configured. Add DEAPI_API_KEY to your .env.local file.');
  }
}

async function toImageBlob(image: Blob | string): Promise<Blob> {
  if (typeof image !== 'string') return image;
  if (!image.startsWith('data:')) {
    throw new Error('String image input must be a data URL');
  }
  return base64ToBlob(image);
}

/**
 * Extract text from an image via OCR (Nanonets). Accepts a Blob or data URL.
 */
export async function ocrImageWithDeApi(
  image: Blob | string,
  model: string = DEAPI_DEFAULTS.OCR_MODEL,
): Promise<string> {
  assertConfigured();
  const imageBlob = await toImageBlob(image);

  const formData = new FormData();
  formData.append('image', imageBlob, 'image.png');
  formData.append('model', model);

  log.info(`OCR with ${model} (${(imageBlob.size / 1024).toFixed(1)} KB image)`);

  return runJobForText({
    directPath: '/images/ocr',
    browserPath: '/api/deapi/ocr',
    label: 'OCR',
    body: formData,
  });
}

/**
 * Upscale an image (RealESRGAN x4). Accepts a Blob or data URL; returns a
 * data URL of the upscaled image.
 */
export async function upscaleImageWithDeApi(
  image: Blob | string,
  model: string = DEAPI_DEFAULTS.IMAGE_UPSCALE_MODEL,
): Promise<string> {
  assertConfigured();
  const imageBlob = await toImageBlob(image);

  const formData = new FormData();
  formData.append('image', imageBlob, 'image.png');
  formData.append('model', model);

  log.info(`Upscaling image with ${model} (${(imageBlob.size / 1024).toFixed(1)} KB)`);

  const resultBlob = await runJobForBlob({
    directPath: '/images/upscales',
    browserPath: '/api/deapi/img-upscale',
    label: 'image upscale',
    body: formData,
  });

  log.info(`Upscaled image: ${(resultBlob.size / 1024).toFixed(1)} KB`);
  return blobToDataUrl(resultBlob, 'image/png');
}
