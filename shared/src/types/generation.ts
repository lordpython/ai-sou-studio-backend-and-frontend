/**
 * Generation / export stage types.
 *
 * Pure, runtime-free type definitions shared between the isomorphic
 * @studio/shared package (machines, production store) and the browser-only
 * @studio/client package (Zustand stores). Kept here — not in the Zustand
 * appStore — so the server can use them without pulling in Zustand.
 */

export type GenerationStage =
  | 'idle'
  | 'transcribing'
  | 'planning'
  | 'generating-images'
  | 'generating-music'
  | 'complete'
  | 'error';

export type ExportFormat = 'mp4' | 'webm' | 'gif';

export type ExportQuality = 'draft' | 'standard' | 'high' | 'ultra';
