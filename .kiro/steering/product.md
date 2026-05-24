# Product

AI Sou Studio is an AI-powered video production platform. It takes a user's brief or topic and runs a multi-agent pipeline that plans content, generates narration, produces visuals and music, mixes audio, adds subtitles, and exports a finished video.

## Core Capabilities

- **Multi-agent production pipeline** — a supervisor orchestrates sequential subagents (import → content → media → enhancement/export) using LangChain + Gemini
- **Video export** — frame-by-frame rendering assembled by FFmpeg via a server-side job queue with hardware encoder detection (NVENC, QSV, AMF, libx264 fallback)
- **AI integrations** — Google Gemini (text, TTS, image via Imagen, video via Veo), DeAPI (image/video generation, background removal), Suno (music generation), YouTube audio import
- **Story mode** — an alternative linear pipeline for screenplay-style productions (breakdown → screenplay → characters → voiceover → visuals)
- **Cloud storage** — Google Cloud Storage for asset persistence; Firebase for auth and story sync
- **Client-side state** — Zustand v5 stores with IndexedDB persistence for production session recovery

## Architecture Split

| Layer | Package | Role |
|---|---|---|
| Backend | `@studio/server` | Express API, job queue, FFmpeg workers, AI route proxies |
| Shared | `@studio/shared` | All business logic, AI services, pipelines, stores, types |
| Frontend | (separate repo) | Consumes `@studio/shared` and the server API |

The `shared` package runs in both browser and Node.js contexts — code must remain environment-agnostic unless explicitly gated.
