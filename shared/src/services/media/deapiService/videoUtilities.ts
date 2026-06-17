/**
 * DeAPI video utilities via v2: upscaling (/videos/upscales), character
 * replacement (/videos/replacements, Wan2.2-Animate), and audio-conditioned
 * generation (/videos/audio-syncs).
 */

import { isDeApiConfigured } from './apiConfig';
import { DEAPI_DEFAULTS } from './models';
import type { VideoUpscaleParams, VideoReplaceParams, AudioSyncParams } from './types';
import { runJobForBlob } from './v2Client';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:VideoUtil');

function assertConfigured(): void {
  if (!isDeApiConfigured()) {
    throw new Error('DeAPI is not configured. Add DEAPI_API_KEY to your .env.local file.');
  }
}

/**
 * Upscale a video (RealESRGAN x2/x4 or FlashVSR). Returns the video Blob.
 * Only pass `scale` for models with configurable scale — fixed-scale models
 * reject the field (check min_scale/max_scale in the model's limits).
 */
export async function upscaleVideoWithDeApi(
  params: VideoUpscaleParams,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  assertConfigured();

  const model = params.model ?? DEAPI_DEFAULTS.VIDEO_UPSCALE_MODEL;

  const formData = new FormData();
  formData.append('video', params.video, params.videoFileName ?? 'video.mp4');
  formData.append('model', model);
  if (params.scale !== undefined) formData.append('scale', String(params.scale));

  log.info(`Upscaling video with ${model} (${(params.video.size / 1024 / 1024).toFixed(1)} MB)`);

  return runJobForBlob(
    {
      directPath: '/videos/upscales',
      browserPath: '/api/deapi/vid-upscale',
      label: 'video upscale',
      body: formData,
      timeoutMs: 120_000,
    },
    onProgress ? (p) => onProgress(p) : undefined,
  );
}

/**
 * Replace the person in a video with a character from a reference image
 * (Wan2.2-Animate). Returns the video Blob.
 */
export async function replaceVideoCharacterWithDeApi(
  params: VideoReplaceParams,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  assertConfigured();

  const model = params.model ?? DEAPI_DEFAULTS.VIDEO_REPLACE_MODEL;

  const formData = new FormData();
  formData.append('video', params.video, params.videoFileName ?? 'video.mp4');
  formData.append('ref_image', params.refImage, params.refImageFileName ?? 'character.png');
  formData.append('model', model);
  if (params.prompt) formData.append('prompt', params.prompt);

  log.info(`Video character replacement with ${model}`);

  return runJobForBlob(
    {
      directPath: '/videos/replacements',
      browserPath: '/api/deapi/video-replace',
      label: 'video replacement',
      body: formData,
      timeoutMs: 120_000,
    },
    onProgress ? (p) => onProgress(p) : undefined,
  );
}

/**
 * Generate a video conditioned on an audio track + prompt (LTX-2.3 audio2video).
 * Returns the video Blob.
 */
export async function generateAudioSyncVideoWithDeApi(
  params: AudioSyncParams,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  assertConfigured();

  const model = params.model ?? DEAPI_DEFAULTS.VIDEO_MODEL;

  const formData = new FormData();
  formData.append('prompt', params.prompt);
  formData.append('audio', params.audio, params.audioFileName ?? 'audio.mp3');
  formData.append('model', model);
  if (params.width !== undefined) formData.append('width', String(params.width));
  if (params.height !== undefined) formData.append('height', String(params.height));
  if (params.frames !== undefined) formData.append('frames', String(params.frames));
  if (params.fps !== undefined) formData.append('fps', String(params.fps));
  if (params.guidance !== undefined) formData.append('guidance', String(params.guidance));
  if (params.steps !== undefined) formData.append('steps', String(params.steps));
  formData.append('seed', String(params.seed ?? -1));

  log.info(`Audio-sync video with ${model}: "${params.prompt.substring(0, 50)}..."`);

  return runJobForBlob(
    {
      directPath: '/videos/audio-syncs',
      browserPath: '/api/deapi/audio-sync',
      label: 'audio-sync video',
      body: formData,
      timeoutMs: 120_000,
    },
    onProgress ? (p) => onProgress(p) : undefined,
  );
}
