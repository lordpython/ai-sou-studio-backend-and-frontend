# 🚀 Production Publish Mega Checklist — AI Soul Studio

Monorepo: `pnpm` workspace → `shared` (xstate machines) · `server` (Express 5 + Vertex AI + GCS) · `frontend` (React 19 + Vite + Capacitor mobile).

> Work top-to-bottom. Anything marked **🔴 BLOCKER** must be resolved before publishing.

---

## 🔴 0. Critical Pre-Flight (read first)

- [ ] **🔴 SECRET EXPOSURE — `VITE_*` keys are shipped to the browser.** Every `VITE_`-prefixed var in `.env` (`VITE_GEMINI_API_KEY`, `VITE_DEAPI_API_KEY`, `VITE_FREESOUND_API_KEY`, `VITE_SUNO_API_KEY`, `VITE_LANGSMITH_API_KEY`, `VITE_FIREBASE_API_KEY`) is **bundled into the client JS and publicly readable**. Move all paid/privileged API calls (Gemini, deAPI, Suno, Freesound, LangSmith) behind the `server` and proxy them. Only truly public keys (e.g. Firebase web config, which is designed to be public but must be locked down with Firebase Security Rules + App Check) may stay client-side.
- [ ] **🔴 Rotate any key that has ever been committed or shipped in a build.** Check `git log -p -- .env` and prior `dist/` bundles.
- [ ] **🔴 Confirm `.env` is gitignored and not tracked.** `git ls-files | grep .env` must return nothing. (`.gitignore` already lists `.env` — verify it was never committed historically.)
- [ ] **🔴 Remove non-source artifacts from the repo** before publishing: `The Boys S05E06 ... .srt`, `server/server_start*.log`, any `temp/` contents, `frontend-demo/` if not shipping.

---

## 1. Secrets & Configuration

- [ ] All required env vars validated at startup (extend `server/env.ts` with zod schema; fail fast with a clear message on missing/invalid vars).
- [ ] Separate `.env` per environment (local / staging / prod) — no prod secrets on dev machines.
- [ ] Secrets stored in a manager (GCP Secret Manager / Vercel env / hosting provider), **not** in `.env` files on the server.
- [ ] `GOOGLE_APPLICATION_CREDENTIALS` / service-account JSON not committed; use workload identity or mounted secret.
- [ ] `PORT`, `GOOGLE_CLOUD_LOCATION`, `GOOGLE_CLOUD_STORAGE_BUCKET` set correctly for prod.
- [ ] Document every env var (name, purpose, required?, example) in a `.env.example`.

## 2. Build & Type Safety

- [ ] `pnpm install --frozen-lockfile` succeeds from a clean checkout.
- [ ] `tsc --noEmit` passes in `shared`, `server`, and `frontend` (zero type errors).
- [ ] `pnpm --filter @studio/frontend build` produces a clean `dist/` with no warnings.
- [ ] Server `start` script (`node --import tsx/esm index.ts`) boots cleanly against prod env. (Consider compiling to JS for prod instead of running `tsx` at runtime.)
- [ ] No `console.log` debug noise left in hot paths; structured logging only.
- [ ] Lockfile committed and in sync (`pnpm install` reports no changes).
- [ ] Bundle size reviewed; code-split heavy routes; tree-shaking confirmed.

## 3. Testing & Quality

- [ ] All xstate machine tests pass (`shared/src/machines/__tests__/*`).
- [ ] Frontend unit tests pass (`pnpm --filter @studio/frontend test:run`).
- [ ] Server route/integration tests pass.
- [ ] Critical user flows covered by E2E (generation → production → export pipeline).
- [ ] Test coverage ≥ 80% on core logic (machines, services, routes).
- [ ] Manual smoke test of the full golden path in a prod-like build (not just dev server).
- [ ] Error/edge cases tested: API timeouts, quota exhaustion, malformed uploads, oversized files.

## 4. Security Hardening (server)

- [ ] `express-rate-limit` applied to **all** public + expensive (AI/generation) endpoints, with sane per-IP/per-user limits.
- [ ] CORS locked to known frontend origins only — no `*` in prod.
- [ ] All request bodies validated with `zod` at the boundary (route handlers).
- [ ] `multer` upload limits enforced: max file size, allowed MIME types, file count; reject everything else.
- [ ] Uploaded files scanned/validated before passing to GCS or AI services; never trust client-declared content type.
- [ ] Add security headers (helmet or equivalent): CSP, HSTS, X-Content-Type-Options, frame options.
- [ ] Authentication/authorization enforced on every protected route (Firebase Auth token verification server-side, not client trust).
- [ ] No stack traces / internal errors leaked to clients; generic error envelope + server-side detailed logs.
- [ ] GCS bucket: least-privilege IAM, no public-read unless intentional, signed URLs with expiry for downloads.
- [ ] Dependency audit clean: `pnpm audit` — no high/critical vulns.

## 5. Firebase / Auth (if used)

- [ ] Firebase Security Rules written and tested (deny-by-default).
- [ ] Firebase App Check enabled to prevent API abuse.
- [ ] Auth domain + authorized domains configured for prod URL.
- [ ] Server verifies ID tokens; never trusts client-supplied uid.

## 6. AI / Cost Controls (Vertex AI, Gemini, deAPI, Suno, etc.)

- [ ] Per-user / global quota + budget alerts configured in GCP and each provider dashboard.
- [ ] Rate limiting + concurrency caps on the job queue (`server/services/jobQueue`) to avoid runaway spend.
- [ ] Retry/backoff with max attempts on AI calls; failed jobs don't loop forever.
- [ ] Timeouts on all external AI requests.
- [ ] Graceful degradation / clear user messaging when a provider is down or quota is hit.
- [ ] LangSmith tracing toggle (`VITE_LANGSMITH_TRACING`) confirmed for prod (and key moved server-side per §0).

## 7. Job Queue & Background Work

- [ ] Job queue survives restarts (persisted) or jobs are idempotent/replayable.
- [ ] Stuck/long-running jobs have a timeout + cleanup.
- [ ] `server/workers` and `server/temp` cleanup runs so temp files don't fill disk.
- [ ] Concurrency limits tuned to instance resources.

## 8. Frontend / Mobile (Capacitor)

- [ ] Production API base URL configured (not localhost / Vite proxy).
- [ ] Vercel Analytics has correct prod project; no PII leakage.
- [ ] i18n: all strings translated, no missing-key fallbacks visible.
- [ ] Responsive + mobile layouts verified; safe-area insets for iOS.
- [ ] Capacitor: `npx cap sync`, app icons/splash set, permissions declared (filesystem, share).
- [ ] Android: signed release build, versionCode/versionName bumped, Play Store listing ready.
- [ ] iOS: provisioning profile, bundle ID, App Store metadata, privacy nutrition labels ready.
- [ ] Deep links / share targets tested on device.
- [ ] Error boundary + offline handling for flaky mobile networks.

## 9. Observability & Ops

- [ ] Structured logging with levels; logs shipped to a aggregator (not just `*.log` files).
- [ ] Health-check endpoint (`/health`) for the server.
- [ ] Error tracking (Sentry or equivalent) wired on both server and frontend.
- [ ] Metrics/dashboards for request latency, error rate, queue depth, AI spend.
- [ ] Alerting on error spikes, queue backlog, and budget thresholds.

## 10. Performance

- [ ] Frontend Core Web Vitals checked (LCP/CLS/INP) on the published build.
- [ ] Large assets/media served via CDN with caching headers.
- [ ] GCS downloads use signed URLs / CDN, not proxied through the server.
- [ ] Server response compression enabled.
- [ ] DB/cache (if any) connection pooling and indexes verified.

## 11. Versioning & Release

- [ ] Package versions bumped (`server`, `frontend`, `shared` are currently `0.0.0`).
- [ ] CHANGELOG / release notes written.
- [ ] Git tag created for the release.
- [ ] Clean commit history; PR reviewed and merged to `main`.
- [ ] CI green on the merge commit.

## 12. Deploy & Rollback

- [ ] Deploy runbook documented (build → deploy server → deploy frontend → cap sync).
- [ ] Zero-downtime / staged rollout strategy.
- [ ] Rollback plan tested (previous version redeployable in minutes).
- [ ] Database/storage migrations (if any) are backward-compatible and reversible.
- [ ] DNS / TLS certs valid for prod domain; HTTPS enforced.

## 13. Legal & Compliance

- [ ] Privacy policy + terms published and linked.
- [ ] AI-generated content licensing/usage terms reviewed (Gemini, Suno music, Freesound attribution!).
- [ ] **Freesound attribution requirements met** (many sounds require CC-BY credit).
- [ ] **Suno / generated-music licensing** confirmed for commercial distribution.
- [ ] GDPR/CCPA: data export/delete, cookie consent if applicable.
- [ ] App store privacy disclosures match actual data collection (Analytics, Firebase).

## 14. Post-Launch Canary

- [ ] Smoke test the live golden path immediately after deploy.
- [ ] Watch error rate + AI spend for the first hour.
- [ ] Verify uploads, generation, and export all work against prod infra.
- [ ] Confirm mobile builds connect to prod backend.

---

### Top 5 things most likely to bite you here
1. **`VITE_*` API keys leaking to the browser** (§0) — fix before anything else.
2. **AI cost runaway** without quotas/concurrency caps (§6, §7).
3. **CORS/rate-limit/upload validation gaps** on Express routes (§4).
4. **Freesound/Suno licensing & attribution** for shipped media (§13).
5. **Repo hygiene** — stray `.srt`, logs, demo folder shipped (§0).
