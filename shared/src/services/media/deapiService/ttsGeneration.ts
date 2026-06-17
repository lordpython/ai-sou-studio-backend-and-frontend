/**
 * DeAPI TTS (text-to-speech) via v2 POST /audio/speech.
 *
 * Three modes (model-dependent — see TTS_MODEL_META.modes):
 *   custom_voice — preset speakers (Kokoro, Chatterbox, Qwen3 CustomVoice)
 *   voice_clone  — clone from 3-10s reference audio (Qwen3 Base, Chatterbox)
 *   voice_design — create a voice from a text description (Qwen3 VoiceDesign)
 *
 * Unlike the legacy v1 /predict endpoint (which streamed audio bytes back),
 * v2 returns a request_id; we poll /jobs/{id} and download result_url.
 */

import { DEAPI_DIRECT_BASE, isBrowser, API_KEY, withExponentialBackoff, pollRequest } from './config';
import { isDeApiConfigured } from './apiConfig';
import { TTS_MODEL_META, DEAPI_DEFAULTS } from './models';
import type { DeApiTtsModel } from './models';
import type { DeApiResponse, SpeechParams } from './types';
import { mediaLogger } from '../../infrastructure/logger';

const log = mediaLogger.child('DeAPI:TTS');

const TTS_NOT_CONFIGURED_MESSAGE =
    "DeAPI API key is not configured on the server.\n\n" +
    "To use DeAPI TTS:\n" +
    "1. Get an API key from https://deapi.ai\n" +
    "2. Add DEAPI_API_KEY=your_key to your .env.local file\n" +
    "3. Restart the development server (npm run dev:all)";

/**
 * Generate speech via deAPI v2 /audio/speech. Returns the audio as a Blob.
 */
export async function generateDeapiSpeech(params: SpeechParams): Promise<Blob> {
    if (!isDeApiConfigured()) {
        throw new Error(TTS_NOT_CONFIGURED_MESSAGE);
    }

    const model = (params.model ?? DEAPI_DEFAULTS.TTS_MODEL) as string;
    const meta = TTS_MODEL_META[model as DeApiTtsModel];
    const mode = params.mode ?? meta?.defaultMode ?? 'custom_voice';
    const format = params.format ?? meta?.format ?? 'mp3';

    const minChars = meta?.minChars ?? 1;
    const maxChars = meta?.maxChars ?? 5000;
    const safeText = params.text.length < minChars
        ? params.text.padEnd(minChars, ' ')
        : params.text.slice(0, maxChars);

    // v2 /audio/speech accepts multipart/form-data (required for ref_audio).
    const formData = new FormData();
    formData.append('text', safeText);
    formData.append('model', model);
    formData.append('mode', mode);
    formData.append('lang', params.lang ?? 'English');
    formData.append('speed', String(params.speed ?? 1));
    formData.append('format', format);
    formData.append('sample_rate', String(params.sampleRate ?? meta?.sampleRate ?? 24000));

    const voice = params.voice ?? meta?.defaultVoice;
    if (mode === 'custom_voice' && voice) {
        formData.append('voice', voice);
    }
    if (params.instruct) {
        formData.append('instruct', params.instruct);
    }
    if (mode === 'voice_clone') {
        if (!params.refAudio) {
            throw new Error('voice_clone mode requires refAudio (3-10s reference audio)');
        }
        formData.append('ref_audio', params.refAudio, 'reference.mp3');
        if (params.refText) formData.append('ref_text', params.refText);
    }

    log.info(`Generating speech: model=${model}, mode=${mode}, text="${safeText.substring(0, 50)}..."`);

    const response = await withExponentialBackoff(async () => {
        const headers: Record<string, string> = { Accept: 'application/json' };

        let endpoint: string;
        if (isBrowser) {
            // Dedicated server route — forwards multipart to deAPI with auth.
            endpoint = '/api/deapi/speech';
        } else {
            endpoint = `${DEAPI_DIRECT_BASE}/audio/speech`;
            headers.Authorization = `Bearer ${API_KEY}`;
            headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AISoulStudio/1.0';
        }

        const resp = await fetch(endpoint, { method: 'POST', headers, body: formData });

        if (!resp.ok) {
            const errorText = await resp.text();
            let errorMessage = `DeAPI TTS request failed (${resp.status})`;
            try {
                const errorJson = JSON.parse(errorText);
                if (errorJson.message) errorMessage = `DeAPI TTS: ${errorJson.message}`;
                else if (errorJson.error) errorMessage = `DeAPI TTS: ${errorJson.error}`;
            } catch {
                if (errorText) errorMessage = `DeAPI TTS: ${errorText.substring(0, 200)}`;
            }
            throw new Error(errorMessage);
        }

        return resp;
    });

    const rawData = await response.json();
    const data: DeApiResponse = rawData.data || rawData;

    let audioUrl: string;
    if (data.result_url) {
        audioUrl = data.result_url;
    } else if (data.status === 'error') {
        throw new Error(data.error || 'TTS generation failed at provider');
    } else if (data.request_id) {
        log.info(`Polling for TTS job: ${data.request_id}`);
        audioUrl = await pollRequest(data.request_id);
    } else {
        throw new Error('No request_id or result_url received from DeAPI /audio/speech');
    }

    const audioBlob = await withExponentialBackoff(async () => {
        const audioResp = await fetch(audioUrl);
        if (!audioResp.ok) {
            throw new Error(`Failed to download generated audio: ${audioResp.status}`);
        }
        return audioResp.blob();
    }, { maxRetries: 3, initialDelayMs: 1000 });

    log.info(`Received ${(audioBlob.size / 1024).toFixed(1)} KB of ${format} audio`);
    const mimeType = format === 'mp3' ? 'audio/mpeg' : `audio/${format}`;
    return audioBlob.type ? audioBlob : new Blob([audioBlob], { type: mimeType });
}

/**
 * Legacy-compatible wrapper used by narratorService: voice-design TTS where
 * `directorNote` describes the desired voice.
 */
export async function generateDeapiQwenTTS(
    text: string,
    directorNote: string,
    language: string = "English",
    model: string = DEAPI_DEFAULTS.TTS_MODEL,
): Promise<Blob> {
    const meta = TTS_MODEL_META[model as DeApiTtsModel];
    return generateDeapiSpeech({
        text,
        model,
        mode: meta?.defaultMode ?? 'voice_design',
        lang: language,
        instruct: directorNote,
    });
}

export const getDeApiTtsModels = () => TTS_MODEL_META;

export const mapLanguageToDeApiFormat = (languageCode?: string): string => {
    if (!languageCode || languageCode === 'auto') return "English";

    const langMap: Record<string, string> = {
        'en': 'English',
        'ar': 'Arabic',
        'zh': 'Chinese',
        'es': 'Spanish',
        'fr': 'French',
        'de': 'German',
        'ru': 'Russian',
        'ja': 'Japanese',
        'ko': 'Korean',
        'hi': 'Hindi',
        'tr': 'Turkish',
        'fa': 'Persian',
        'ur': 'Urdu',
        'he': 'Hebrew'
    };

    return langMap[languageCode] || "English";
};
