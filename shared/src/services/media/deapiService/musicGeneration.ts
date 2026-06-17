/**
 * DeAPI music generation via v2 POST /audio/music (ACE-Step models).
 */

import { isDeApiConfigured } from './apiConfig';
import { DEAPI_DEFAULTS, MUSIC_MODEL_META } from './models';
import type { DeApiMusicModel } from './models';
import type { MusicParams } from './types';
import { runJobForBlob } from './v2Client';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:Music');

/**
 * Generate a music track from a text description. Returns the audio Blob.
 *
 * Tips (per deAPI docs): use `lyrics: "[Instrumental]"` for instrumental
 * tracks; turbo models want ~8 inference steps, base models 32+.
 */
export async function generateMusicWithDeApi(
  params: MusicParams,
  onProgress?: (progress: number) => void,
): Promise<Blob> {
  if (!isDeApiConfigured()) {
    throw new Error('DeAPI is not configured. Add DEAPI_API_KEY to your .env.local file.');
  }

  const model = (params.model ?? DEAPI_DEFAULTS.MUSIC_MODEL) as string;
  const meta = MUSIC_MODEL_META[model as DeApiMusicModel];
  const steps = params.inferenceSteps ?? meta?.defaultSteps ?? 8;
  const duration = params.duration ?? 60;

  const formData = new FormData();
  formData.append('caption', params.caption);
  formData.append('model', model);
  formData.append('duration', String(duration));
  formData.append('inference_steps', String(steps));
  if (params.lyrics) formData.append('lyrics', params.lyrics);
  if (params.bpm !== undefined) formData.append('bpm', String(params.bpm));
  if (params.keyscale) formData.append('keyscale', params.keyscale);
  if (params.timesignature !== undefined) formData.append('timesignature', String(params.timesignature));
  if (params.vocalLanguage) formData.append('vocal_language', params.vocalLanguage);
  if (params.guidanceScale !== undefined) formData.append('guidance_scale', String(params.guidanceScale));
  if (params.seed !== undefined) formData.append('seed', String(params.seed));
  if (params.format) formData.append('format', params.format);
  if (params.referenceAudio) formData.append('reference_audio', params.referenceAudio, 'reference.mp3');

  log.info(`Generating music: model=${model}, ${duration}s, caption="${params.caption.substring(0, 60)}..."`);

  return runJobForBlob(
    {
      directPath: '/audio/music',
      browserPath: '/api/deapi/music',
      label: 'music',
      body: formData,
    },
    onProgress ? (p) => onProgress(p) : undefined,
  );
}
