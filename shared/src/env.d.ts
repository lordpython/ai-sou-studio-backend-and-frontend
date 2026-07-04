// DOM-free ImportMeta augmentation for the isomorphic @studio/shared package.
//
// Used by services that access import.meta.env (e.g., logger.ts,
// cloudStorageService.ts). `env` is optional because Node.js (server) does not
// define `import.meta.env`; call sites must guard with optional chaining or
// fall back to `process.env`.
//
// This file intentionally declares NO DOM globals — @studio/shared must remain
// server-safe. Browser packages (@studio/client, frontend) pull in Vite's
// `vite/client` types which provide the full DOM-aware ImportMetaEnv.

interface ImportMetaEnv {
  readonly VITE_USE_MULTI_AGENT?: string;
  readonly VITE_GEMINI_API_KEY?: string;
  readonly VITE_FREESOUND_API_KEY?: string;
  readonly VITE_SUNO_API_KEY?: string;
  readonly VITE_DEAPI_API_KEY?: string;
  readonly VITE_LANGSMITH_API_KEY?: string;
  readonly VITE_LANGSMITH_PROJECT?: string;
  readonly VITE_SERVER_URL?: string;
  readonly VITE_CLOUD_UPLOAD_DISABLED?: string;
  readonly VITE_ENABLE_RAG?: string;
  readonly VITE_ENABLE_SEMANTIC_MEMORY?: string;
  readonly VITE_ENABLE_ENTITY_MEMORY?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly GOOGLE_CLOUD_PROJECT?: string;
  readonly PROD?: boolean;
  readonly DEV?: boolean;
  readonly MODE?: string;
  readonly [key: string]: string | boolean | undefined;
}

interface ImportMeta {
  readonly env?: ImportMetaEnv;
  readonly url: string;
  /**
   * Vite build-time glob import. NOTE: this is a Vite/Bundler-only feature
   * (replaced at build time, undefined under plain Node/tsx). Declared here so
   * the prompt template loader compiles; the template loader is slated to move
   * to @studio/client in a follow-up wave.
   */
  glob<T = unknown>(
    pattern: string,
    options?: { eager?: boolean; as?: string; query?: string; import?: string }
  ): Record<string, T>;
}
