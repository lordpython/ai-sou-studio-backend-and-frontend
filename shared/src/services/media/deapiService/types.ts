/**
 * DeAPI public types and interfaces
 */

export type {
  DeApiImageModel,
  DeApiImageEditModel,
  DeApiVideoModel,
  DeApiTtsModel,
  DeApiTtsMode,
  DeApiMusicModel,
  DeApiUtilityModel,
} from './models';
export { DEAPI_TTS_MODELS, IMAGE_MODEL_RECOMMENDATIONS as MODEL_RECOMMENDATIONS } from './models';

export type DeApiTier = "basic" | "premium" | "unknown";

export interface DeApiResponse {
  request_id: string;
  status: "pending" | "processing" | "done" | "error";
  /** v2 returns a number; v1 returned a string. */
  progress?: string | number;
  preview?: string | null;
  result_url?: string;
  /** Alternative format URLs (jpg, webp) for image-producing jobs. */
  results_alt_formats?: { jpg?: string | null; webp?: string | null } | null;
  /** Text result (transcription, OCR, embeddings) when status is done. */
  result?: string | null;
  error?: string;
}

/** v2 LoRA entry — array form replaces the v1 comma-separated string. */
export interface DeApiLora {
  name: string;
  weight: number;
}

export interface Txt2ImgParams {
  prompt: string;
  model?: import('./models').DeApiImageModel;
  width?: number;
  height?: number;
  guidance?: number;
  steps?: number;
  seed?: number;
  negative_prompt?: string;
  loras?: DeApiLora[];
  webhook_url?: string;
}

export interface Txt2VideoParams {
  prompt: string;
  model?: string;
  width?: number;
  height?: number;
  guidance?: number;
  steps?: number;
  frames?: number;
  fps?: number;
  seed?: number;
  webhook_url?: string;
}

export interface Img2VideoParams {
  first_frame_image: string;
  last_frame_image?: string;
  prompt: string;
  model?: string;
  width?: number;
  height?: number;
  guidance?: number;
  steps?: number;
  frames?: number;
  fps?: number;
  seed?: number;
  webhook_url?: string;
}

export interface CostEstimate {
  imageCount: number;
  videoCount: number;
  estimatedCostUSD: number;
  breakdown: {
    images: number;
    videos: number;
  };
}

export interface BatchGenerationItem {
  id: string;
  prompt: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  model?: import('./models').DeApiImageModel;
  negativePrompt?: string;
}

export interface BatchGenerationResult {
  id: string;
  success: boolean;
  imageUrl?: string;
  error?: string;
}

export interface BatchGenerationProgress {
  completed: number;
  total: number;
  currentBatch: number;
  totalBatches: number;
  results: BatchGenerationResult[];
}

// ─── v2 capability params ────────────────────────────────────────────────────

export interface SpeechParams {
  text: string;
  model?: import('./models').DeApiTtsModel | string;
  /** custom_voice (default), voice_clone, or voice_design. */
  mode?: import('./models').DeApiTtsMode;
  /** Voice slug — required for custom_voice mode on models with preset voices. */
  voice?: string;
  lang?: string;
  speed?: number;
  format?: string;
  sampleRate?: number;
  /** Voice description (voice_design) or style/emotion control (custom_voice). */
  instruct?: string;
  /** Reference audio (3-10s) for voice_clone mode. */
  refAudio?: Blob;
  /** Optional transcript of the reference audio. */
  refText?: string;
}

export interface MusicParams {
  /** Text description of the music to generate. */
  caption: string;
  model?: import('./models').DeApiMusicModel | string;
  /** Lyrics; use "[Instrumental]" for instrumental tracks. */
  lyrics?: string;
  /** Duration in seconds (10-600). */
  duration?: number;
  bpm?: number;
  /** Musical key/scale, e.g. "C major". */
  keyscale?: string;
  /** Time signature: 2, 3, 4, or 6. */
  timesignature?: number;
  vocalLanguage?: string;
  inferenceSteps?: number;
  guidanceScale?: number;
  seed?: number;
  format?: string;
  /** Reference audio for style transfer. */
  referenceAudio?: Blob;
}

export interface TranscriptionParams {
  /** URL source (YouTube, X, Twitch, Kick, TikTok, X Spaces). */
  sourceUrl?: string;
  /** Uploaded audio/video file (mutually exclusive with sourceUrl). */
  sourceFile?: Blob;
  sourceFileName?: string;
  includeTimestamps?: boolean;
  model?: string;
}

export interface EmbeddingsParams {
  input: string | string[];
  model?: string;
}

export interface VideoUpscaleParams {
  video: Blob;
  videoFileName?: string;
  model?: string;
  /** Scale factor — only for models with configurable scale. */
  scale?: number;
}

export interface VideoReplaceParams {
  video: Blob;
  videoFileName?: string;
  /** Reference character image that replaces the person in the video. */
  refImage: Blob;
  refImageFileName?: string;
  prompt?: string;
  model?: string;
}

export interface AudioSyncParams {
  prompt: string;
  /** Audio track that conditions the video generation. */
  audio: Blob;
  audioFileName?: string;
  model?: string;
  width?: number;
  height?: number;
  frames?: number;
  fps?: number;
  guidance?: number;
  steps?: number;
  seed?: number;
}

