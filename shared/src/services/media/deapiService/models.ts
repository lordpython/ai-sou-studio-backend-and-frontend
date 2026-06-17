/**
 * DeAPI Model Registry — Single source of truth for all DeAPI model slugs.
 *
 * Models are dynamically available via GET /api/v2/models,
 * but we pin known-good slugs here for type safety and UI display.
 * Synced with the live /api/v2/models list (25 models).
 *
 * Categories:
 *   IMAGE       — txt2img (generation), img2img (edits)
 *   VIDEO       — txt2video, img2video, audio2video
 *   TTS         — txt2audio (custom_voice / voice_clone / voice_design modes)
 *   MUSIC       — txt2music
 *   UTILITY     — img-rmbg, img-upscale, vid-upscale, transcribe, OCR,
 *                 embeddings, video-replace
 */

// ─── Image Models (txt2img) ──────────────────────────────────────────────────

export const DEAPI_IMAGE_MODELS = {
  FLUX_SCHNELL: 'Flux1schnell',
  FLUX_2_KLEIN: 'Flux_2_Klein_4B_BF16',
  ZIMAGE_TURBO: 'ZImageTurbo_INT8',
  ZANIME_DISTILL: 'ZAnimeDistill_8Step_INT8',
} as const;

export type DeApiImageModel = typeof DEAPI_IMAGE_MODELS[keyof typeof DEAPI_IMAGE_MODELS];

export const ALL_IMAGE_MODEL_SLUGS = Object.values(DEAPI_IMAGE_MODELS);

export const IMAGE_MODEL_META: Record<DeApiImageModel, {
  name: string;
  description: string;
  speed: 'fastest' | 'fast' | 'standard';
  supportsGuidance: boolean;
  supportsImg2Img: boolean;
  defaultSteps: number;
  maxSteps: number;
}> = {
  [DEAPI_IMAGE_MODELS.FLUX_SCHNELL]: {
    name: 'FLUX.1 Schnell',
    description: 'Fastest image generation, good for previews',
    speed: 'fastest',
    supportsGuidance: false,
    supportsImg2Img: false,
    defaultSteps: 4,
    maxSteps: 10,
  },
  [DEAPI_IMAGE_MODELS.FLUX_2_KLEIN]: {
    name: 'FLUX.2 Klein',
    description: 'Fast with guidance support, good for storyboards (txt2img + img2img)',
    speed: 'fast',
    supportsGuidance: true,
    supportsImg2Img: true,
    defaultSteps: 4,
    maxSteps: 10,
  },
  [DEAPI_IMAGE_MODELS.ZIMAGE_TURBO]: {
    name: 'Z-Image-Turbo',
    description: 'Photorealistic quality at turbo speed',
    speed: 'standard',
    supportsGuidance: true,
    supportsImg2Img: false,
    defaultSteps: 4,
    maxSteps: 10,
  },
  [DEAPI_IMAGE_MODELS.ZANIME_DISTILL]: {
    name: 'Z-Anime Distill 8-Step',
    description: 'Anime / animation styles, distilled for fast generation',
    speed: 'fast',
    supportsGuidance: true,
    supportsImg2Img: false,
    defaultSteps: 8,
    maxSteps: 8,
  },
};

export const IMAGE_MODEL_RECOMMENDATIONS = {
  speed: DEAPI_IMAGE_MODELS.FLUX_SCHNELL,
  storyboard: DEAPI_IMAGE_MODELS.FLUX_2_KLEIN,
  quality: DEAPI_IMAGE_MODELS.ZIMAGE_TURBO,
  anime: DEAPI_IMAGE_MODELS.ZANIME_DISTILL,
} as const;

// ─── Image Edit Models (img2img / images/edits) ─────────────────────────────

export const DEAPI_IMAGE_EDIT_MODELS = {
  QWEN_IMAGE_EDIT: 'QwenImageEdit_Plus_NF4',
  FLUX_2_KLEIN: 'Flux_2_Klein_4B_BF16',
} as const;

export type DeApiImageEditModel = typeof DEAPI_IMAGE_EDIT_MODELS[keyof typeof DEAPI_IMAGE_EDIT_MODELS];

// ─── Video Models ────────────────────────────────────────────────────────────

export const DEAPI_VIDEO_MODELS = {
  LTX2_22B: 'Ltx2_3_22B_Dist_INT8',
  LTX2_19B: 'Ltx2_19B_Dist_FP8',
  LTXV_13B: 'Ltxv_13B_0_9_8_Distilled_FP8',
} as const;

export type DeApiVideoModel = typeof DEAPI_VIDEO_MODELS[keyof typeof DEAPI_VIDEO_MODELS];

export const ALL_VIDEO_MODEL_SLUGS = Object.values(DEAPI_VIDEO_MODELS);

export const VIDEO_MODEL_META: Record<DeApiVideoModel, {
  name: string;
  description: string;
  supportsAudioToVideo: boolean;
  defaultFrames: number;
  defaultFps: number;
  defaultGuidance: number;
  defaultSteps: number;
}> = {
  [DEAPI_VIDEO_MODELS.LTX2_22B]: {
    name: 'LTX-2.3 22B Distilled',
    description: 'Highest-quality text/image/audio-to-video generation',
    supportsAudioToVideo: true,
    defaultFrames: 120,
    defaultFps: 30,
    defaultGuidance: 0,
    defaultSteps: 1,
  },
  [DEAPI_VIDEO_MODELS.LTX2_19B]: {
    name: 'LTX-2 19B Distilled',
    description: 'Fast high-quality text/image-to-video generation',
    supportsAudioToVideo: false,
    defaultFrames: 120,
    defaultFps: 30,
    defaultGuidance: 0,
    defaultSteps: 1,
  },
  [DEAPI_VIDEO_MODELS.LTXV_13B]: {
    name: 'LTX-Video 0.9.8 13B',
    description: 'Lighter text/image-to-video model, lower cost',
    supportsAudioToVideo: false,
    defaultFrames: 97,
    defaultFps: 24,
    defaultGuidance: 0,
    defaultSteps: 1,
  },
};

// ─── TTS Models ──────────────────────────────────────────────────────────────

export type DeApiTtsMode = 'custom_voice' | 'voice_clone' | 'voice_design';

export const DEAPI_TTS_MODELS = {
  QWEN3_VOICE_DESIGN: 'Qwen3_TTS_12Hz_1_7B_VoiceDesign',
  QWEN3_CUSTOM_VOICE: 'Qwen3_TTS_12Hz_1_7B_CustomVoice',
  QWEN3_VOICE_CLONE: 'Qwen3_TTS_12Hz_1_7B_Base',
  KOKORO: 'Kokoro',
  CHATTERBOX: 'Chatterbox',
} as const;

export type DeApiTtsModel = typeof DEAPI_TTS_MODELS[keyof typeof DEAPI_TTS_MODELS];

export const ALL_TTS_MODEL_SLUGS = Object.values(DEAPI_TTS_MODELS);

export const TTS_MODEL_META: Record<DeApiTtsModel, {
  name: string;
  description: string;
  modes: readonly DeApiTtsMode[];
  defaultMode: DeApiTtsMode;
  /** Default voice slug for custom_voice mode (null when not applicable). */
  defaultVoice: string | null;
  maxChars: number;
  minChars: number;
  sampleRate: number;
  format: string;
  languages: string[];
}> = {
  [DEAPI_TTS_MODELS.QWEN3_VOICE_DESIGN]: {
    name: 'Qwen3 TTS VoiceDesign',
    description: 'Create a voice from a natural-language description (director notes)',
    modes: ['voice_design'],
    defaultMode: 'voice_design',
    defaultVoice: null,
    maxChars: 5000,
    minChars: 10,
    sampleRate: 24000,
    format: 'mp3',
    languages: [
      'English', 'Arabic', 'Chinese', 'Spanish', 'French',
      'German', 'Russian', 'Japanese', 'Korean',
    ],
  },
  [DEAPI_TTS_MODELS.QWEN3_CUSTOM_VOICE]: {
    name: 'Qwen3 TTS CustomVoice',
    description: 'Preset speakers with style/emotion control via instruct',
    modes: ['custom_voice'],
    defaultMode: 'custom_voice',
    defaultVoice: null,
    maxChars: 5000,
    minChars: 10,
    sampleRate: 24000,
    format: 'mp3',
    languages: [
      'English', 'Arabic', 'Chinese', 'Spanish', 'French',
      'German', 'Russian', 'Japanese', 'Korean',
    ],
  },
  [DEAPI_TTS_MODELS.QWEN3_VOICE_CLONE]: {
    name: 'Qwen3 TTS VoiceClone',
    description: 'Clone a voice from 3-10s of reference audio',
    modes: ['voice_clone'],
    defaultMode: 'voice_clone',
    defaultVoice: null,
    maxChars: 5000,
    minChars: 10,
    sampleRate: 24000,
    format: 'mp3',
    languages: [
      'English', 'Arabic', 'Chinese', 'Spanish', 'French',
      'German', 'Russian', 'Japanese', 'Korean',
    ],
  },
  [DEAPI_TTS_MODELS.KOKORO]: {
    name: 'Kokoro',
    description: 'Fast lightweight TTS with preset voices',
    modes: ['custom_voice'],
    defaultMode: 'custom_voice',
    defaultVoice: 'af_sky',
    maxChars: 5000,
    minChars: 1,
    sampleRate: 24000,
    format: 'mp3',
    languages: ['English'],
  },
  [DEAPI_TTS_MODELS.CHATTERBOX]: {
    name: 'Chatterbox',
    description: 'Expressive conversational TTS',
    modes: ['custom_voice', 'voice_clone'],
    defaultMode: 'custom_voice',
    defaultVoice: null,
    maxChars: 5000,
    minChars: 1,
    sampleRate: 24000,
    format: 'mp3',
    languages: ['English'],
  },
};

// ─── Music Models ────────────────────────────────────────────────────────────

export const DEAPI_MUSIC_MODELS = {
  ACESTEP_TURBO: 'AceStep_1_5_Turbo',
  ACESTEP_BASE: 'AceStep_1_5_Base',
  ACESTEP_XL_TURBO: 'AceStep_1_5_XL_Turbo_INT8',
} as const;

export type DeApiMusicModel = typeof DEAPI_MUSIC_MODELS[keyof typeof DEAPI_MUSIC_MODELS];

export const MUSIC_MODEL_META: Record<DeApiMusicModel, {
  name: string;
  description: string;
  /** Recommended inference steps (turbo models need fewer). */
  defaultSteps: number;
}> = {
  [DEAPI_MUSIC_MODELS.ACESTEP_TURBO]: {
    name: 'ACE-Step 1.5 Turbo',
    description: 'Fast music generation, good default',
    defaultSteps: 8,
  },
  [DEAPI_MUSIC_MODELS.ACESTEP_BASE]: {
    name: 'ACE-Step 1.5 Base',
    description: 'Higher quality, slower (use 32+ steps)',
    defaultSteps: 32,
  },
  [DEAPI_MUSIC_MODELS.ACESTEP_XL_TURBO]: {
    name: 'ACE-Step 1.5 XL Turbo',
    description: 'Larger turbo model — best quality/speed balance',
    defaultSteps: 8,
  },
};

// ─── Utility Models ──────────────────────────────────────────────────────────

export const DEAPI_UTILITY_MODELS = {
  BG_REMOVAL: 'Ben2',
  IMAGE_UPSCALE: 'RealESRGAN_x4',
  VIDEO_UPSCALE_X4: 'RealESRGAN_Vid_x4',
  VIDEO_UPSCALE_X2: 'RealESRGAN_Vid_x2',
  VIDEO_UPSCALE_FLASH: 'FlashVSR_Tiny',
  TRANSCRIBE: 'WhisperLargeV3',
  OCR: 'Nanonets_Ocr_S_F16',
  EMBEDDING: 'Bge_M3_FP16',
  VIDEO_REPLACE: 'Wan2_2_Animate_14B_INT8',
} as const;

export type DeApiUtilityModel = typeof DEAPI_UTILITY_MODELS[keyof typeof DEAPI_UTILITY_MODELS];

// ─── Defaults ────────────────────────────────────────────────────────────────

export const DEAPI_DEFAULTS = {
  IMAGE_MODEL: DEAPI_IMAGE_MODELS.FLUX_SCHNELL,
  VIDEO_MODEL: DEAPI_VIDEO_MODELS.LTX2_22B,
  TTS_MODEL: DEAPI_TTS_MODELS.QWEN3_VOICE_DESIGN,
  MUSIC_MODEL: DEAPI_MUSIC_MODELS.ACESTEP_XL_TURBO,
  BG_REMOVAL_MODEL: DEAPI_UTILITY_MODELS.BG_REMOVAL,
  IMG2IMG_MODEL: DEAPI_IMAGE_MODELS.FLUX_2_KLEIN,
  IMAGE_EDIT_MODEL: DEAPI_IMAGE_EDIT_MODELS.QWEN_IMAGE_EDIT,
  IMAGE_UPSCALE_MODEL: DEAPI_UTILITY_MODELS.IMAGE_UPSCALE,
  VIDEO_UPSCALE_MODEL: DEAPI_UTILITY_MODELS.VIDEO_UPSCALE_X2,
  TRANSCRIBE_MODEL: DEAPI_UTILITY_MODELS.TRANSCRIBE,
  OCR_MODEL: DEAPI_UTILITY_MODELS.OCR,
  EMBEDDING_MODEL: DEAPI_UTILITY_MODELS.EMBEDDING,
  VIDEO_REPLACE_MODEL: DEAPI_UTILITY_MODELS.VIDEO_REPLACE,
} as const;

// ─── v2 Endpoint Registry (paths relative to https://api.deapi.ai/api/v2) ────

export const DEAPI_V2_ENDPOINTS = {
  IMAGE_GENERATIONS: '/images/generations',
  IMAGE_EDITS: '/images/edits',
  IMAGE_OCR: '/images/ocr',
  IMAGE_BG_REMOVALS: '/images/background-removals',
  IMAGE_UPSCALES: '/images/upscales',
  VIDEO_GENERATIONS: '/videos/generations',
  VIDEO_ANIMATIONS: '/videos/animations',
  VIDEO_AUDIO_SYNCS: '/videos/audio-syncs',
  VIDEO_REPLACEMENTS: '/videos/replacements',
  VIDEO_UPSCALES: '/videos/upscales',
  AUDIO_SPEECH: '/audio/speech',
  AUDIO_MUSIC: '/audio/music',
  AUDIO_TRANSCRIPTIONS: '/audio/transcriptions',
  EMBEDDINGS: '/embeddings',
  JOBS: '/jobs',
  MODELS: '/models',
  BALANCE: '/account/balance',
} as const;

/**
 * Legacy v1 endpoint names kept only for the prompt-enhancement endpoints,
 * which per the v2 docs continue to share the v1 URL path.
 */
export const DEAPI_ENDPOINTS = {
  PROMPT_IMAGE: '/prompt/image',
  PROMPT_VIDEO: '/prompt/video',
  PROMPT_IMG2IMG: '/prompt/image2image',
  PROMPT_SPEECH: '/prompt/speech',
} as const;

// ─── Model Resolvers ─────────────────────────────────────────────────────────
// Persisted state (localStorage/Firestore) stores model slugs as bare strings.
// These resolvers validate a slug against the pinned registry and fall back to
// the category default, so stale/retired slugs degrade gracefully instead of
// failing with a 422 at generation time.

function makeResolver<T extends string>(known: readonly T[], fallback: T) {
  return (slug?: string | null): T =>
    slug && (known as readonly string[]).includes(slug) ? (slug as T) : fallback;
}

/** Resolve a persisted slug to a known image model, falling back to the default. */
export const resolveImageModel = makeResolver<DeApiImageModel>(
  ALL_IMAGE_MODEL_SLUGS, DEAPI_DEFAULTS.IMG2IMG_MODEL,
);

/** Resolve a persisted slug to a known video model, falling back to the default. */
export const resolveVideoModel = makeResolver<DeApiVideoModel>(
  ALL_VIDEO_MODEL_SLUGS, DEAPI_DEFAULTS.VIDEO_MODEL,
);

/** Resolve a persisted slug to a known TTS model, falling back to the default. */
export const resolveTtsModel = makeResolver<DeApiTtsModel>(
  ALL_TTS_MODEL_SLUGS, DEAPI_DEFAULTS.TTS_MODEL,
);

/** Resolve a persisted slug to a known music model, falling back to the default. */
export const resolveMusicModel = makeResolver<DeApiMusicModel>(
  Object.values(DEAPI_MUSIC_MODELS), DEAPI_DEFAULTS.MUSIC_MODEL,
);

// ─── Dynamic Model Discovery ────────────────────────────────────────────────

export { deApiModelRegistry } from './modelDiscovery';
export type { DiscoveredModel, InferenceType } from './modelDiscovery';
