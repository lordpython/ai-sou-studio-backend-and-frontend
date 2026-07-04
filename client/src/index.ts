/**
 * @studio/client — browser-only package.
 *
 * Receives modules moved out of @studio/shared (Zustand stores, IndexedDB
 * persistence, Firebase client, FFmpeg WASM, Capacitor platform utils,
 * framer-motion/clsx UI utils, browser SSE/export machines, etc.).
 *
 * Depends on @studio/shared (isomorphic core). Must NOT be imported by
 * @studio/server or by @studio/shared.
 */
export {};
