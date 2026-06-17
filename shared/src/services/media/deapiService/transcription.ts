/**
 * DeAPI unified transcription via v2 POST /audio/transcriptions.
 *
 * Accepts a URL (YouTube, X/Twitter + Spaces, Twitch, Kick, TikTok) or an
 * uploaded audio/video file — source type is auto-detected by the API.
 */

import { isDeApiConfigured } from './apiConfig';
import { DEAPI_DEFAULTS } from './models';
import type { TranscriptionParams } from './types';
import { runJobForText } from './v2Client';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:Transcribe');

/**
 * Transcribe audio/video from a URL or uploaded file. Returns the transcript.
 */
export async function transcribeWithDeApi(params: TranscriptionParams): Promise<string> {
  if (!isDeApiConfigured()) {
    throw new Error('DeAPI is not configured. Add DEAPI_API_KEY to your .env.local file.');
  }
  if (!params.sourceUrl && !params.sourceFile) {
    throw new Error('transcribeWithDeApi requires either sourceUrl or sourceFile');
  }
  if (params.sourceUrl && params.sourceFile) {
    throw new Error('sourceUrl and sourceFile are mutually exclusive');
  }

  const model = params.model ?? DEAPI_DEFAULTS.TRANSCRIBE_MODEL;

  const formData = new FormData();
  formData.append('model', model);
  formData.append('include_ts', params.includeTimestamps ? '1' : '0');
  if (params.sourceUrl) {
    formData.append('source_url', params.sourceUrl);
    log.info(`Transcribing URL: ${params.sourceUrl.substring(0, 80)}`);
  }
  if (params.sourceFile) {
    formData.append('source_file', params.sourceFile, params.sourceFileName ?? 'media.mp4');
    log.info(`Transcribing uploaded file (${(params.sourceFile.size / 1024 / 1024).toFixed(1)} MB)`);
  }

  return runJobForText({
    directPath: '/audio/transcriptions',
    browserPath: '/api/deapi/transcribe',
    label: 'transcription',
    body: formData,
    timeoutMs: 120_000,
  });
}
