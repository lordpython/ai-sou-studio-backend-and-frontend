# Pre-flight Style Picker + Video Description Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Before any AI agents run, the user picks a visual style from a tile gallery (Google-Flow-style) and writes the video description — in both story-workspace entry paths — and that style is threaded end-to-end into image generation.

**Architecture:** A shared canonical mapping (`VisualStyleKey` → art-style prompt string) fixes the existing vocabulary split between the UI style catalog (`VISUAL_STYLES`, keys like `ANIME`) and the prompt layer (`IMAGE_STYLE_MODIFIERS`, keys like `Anime / Manga`). A new reusable `StyleTileGallery` component is embedded in both entry surfaces: `FormatSelector` (automated format pipelines) and `IdeaView` (interactive movie/animation story flow). The chosen style travels via a new optional `PipelineRequest.visualStyle` field (art-style string, resolved at the UI boundary) for format pipelines, and via the existing `storyState.visualStyle` (stays a `VisualStyleKey`, converted at image-generation call sites) for the interactive story flow.

**Tech Stack:** React + TypeScript (frontend), Vitest + @testing-library/react + fast-check (tests), pnpm workspace (`@studio/frontend`, `@studio/shared`).

## Global Constraints

- pnpm workspace: frontend tests run with `pnpm --filter @studio/frontend exec vitest run <file>`, shared tests with `pnpm --filter @studio/shared exec vitest run <file>`. Run from repo root `C:\Users\noone\Documents\Projects\ai-sou-studio-backend`.
- `@/constants/*`, `@/services/*`, `@/types` aliases in frontend resolve to `shared/src/*` (see `frontend/vite.config.ts:115-131`). `@/components`, `@/hooks` stay in `frontend/`.
- `shared` has a pre-existing `tsc --noEmit` error baseline of 12. Do not add new type errors; do not try to fix the pre-existing 12.
- Keep `Record<VisualStyleKey, …>` maps exhaustive (project convention).
- No `console.log` — use the existing logger services if logging is needed (none should be).
- Immutability: never mutate state objects; use spread.
- Conventional commit messages (`feat:`, `fix:`, `test:`, `refactor:`). No attribution footer (disabled globally in this user's setup).
- i18n: reuse the existing `story.visualStyle` key ("Visual Style" / Arabic equivalent — both locales already have it). Do NOT invent new locale keys; hardcoded-English components (FormatSelector) stay hardcoded-English for the new section label to match their existing copy.
- Out of scope (do not touch): the chat-driven `VideoProductionPanel` workflow, aspect-ratio selection at entry, the New Project wizard (`NewProjectScreen.tsx`), sample images for style tiles (gradient fallbacks are used).

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `shared/src/constants/visualStyles.ts` | Modify | Add `VISUAL_STYLE_ART_MAP` + `visualStyleToArtStyle()` — the single UI-key → prompt-string mapping |
| `shared/src/constants/visualStyles.test.ts` | Create | Prove every style key maps to a real prompt-modifier entry |
| `shared/src/constants/styles.ts` | Modify | Add `Film Noir` to `ART_STYLES`, `IMAGE_STYLE_MODIFIERS`, `VIDEO_STYLE_MODIFIERS` (only style with no counterpart) |
| `shared/src/services/prompt/imageStyleGuide.ts` | Modify | Add `"film noir"` entry to `STYLE_DEFAULTS` |
| `shared/src/services/pipelines/formatRouter.ts` | Modify | `PipelineRequest.visualStyle?: string` (art-style string) |
| `shared/src/services/pipelines/BasePipeline.ts` | Modify | `getVisualStyle` prefers `ctx.request.visualStyle` |
| `shared/src/services/pipelines/musicVideo.ts` | Modify | Genre-derived override respects explicit request style |
| `shared/src/services/pipelines/movieAnimation.ts` | Modify | Pass `request.visualStyle` into `runStoryPipeline` |
| `shared/src/services/pipelines/visualStyleRequest.test.ts` | Create | Verify request-override resolution |
| `frontend/components/creation/StyleTileGallery.tsx` | Create | Reusable compact style-tile grid (also exports `getStyleGradient`) |
| `frontend/components/creation/StyleTileGallery.test.tsx` | Create | Render + selection behavior |
| `frontend/components/story/StyleSelector.tsx` | Modify | Import `getStyleGradient` from StyleTileGallery (delete local copy) |
| `frontend/components/video-production/FormatSelector.tsx` | Modify | Embed style gallery, new props |
| `frontend/hooks/useFormatPipeline.ts` | Modify | `visualStyle` state + pass art-style string into `formatRouter.dispatch` |
| `frontend/hooks/useFormatPipeline.test.tsx` | Create | Dispatch receives converted style |
| `frontend/components/story/IdeaView.tsx` | Modify | Embed style gallery; `onGenerate` gains style param |
| `frontend/components/story/IdeaView.test.tsx` | Create | Submit passes selected style |
| `frontend/components/story/StoryWorkspace/index.tsx` | Modify | Thread new props/signatures through both IdeaView call sites + FormatSelector |
| `frontend/screens/StoryPanel.tsx` | Modify | Commit style to story state before `generateBreakdown` |
| `frontend/hooks/useStoryGeneration/index.ts` | Modify | Convert stored style key → art style at all image call sites (fixes latent ANIME-falls-back-to-Cinematic bug) |

---

### Task 1: Canonical style mapping in shared constants

**Files:**
- Modify: `shared/src/constants/visualStyles.ts` (append after `VisualStyleKey` export, line 153)
- Modify: `shared/src/constants/styles.ts`
- Modify: `shared/src/services/prompt/imageStyleGuide.ts` (STYLE_DEFAULTS table, lines 75–203)
- Test: `shared/src/constants/visualStyles.test.ts`

**Interfaces:**
- Consumes: existing `VISUAL_STYLES`, `VisualStyleKey` (visualStyles.ts), `IMAGE_STYLE_MODIFIERS`/`VIDEO_STYLE_MODIFIERS` (styles.ts).
- Produces: `export function visualStyleToArtStyle(style: string | null | undefined): string` — maps a `VisualStyleKey` (e.g. `'ANIME'`) to its art-style prompt name (e.g. `'Anime / Manga'`); passes through any other non-empty string unchanged (legacy values like `'Cinematic'`, `'Pop Music Video'`); returns `'Cinematic'` for null/undefined/empty. Also `export const VISUAL_STYLE_ART_MAP: Record<VisualStyleKey, string>`. All later tasks import `visualStyleToArtStyle` from `@/constants/visualStyles` (frontend) or relative path (shared).

- [ ] **Step 1: Write the failing test**

Create `shared/src/constants/visualStyles.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { VISUAL_STYLES, VISUAL_STYLE_ART_MAP, visualStyleToArtStyle } from './visualStyles';
import { IMAGE_STYLE_MODIFIERS, VIDEO_STYLE_MODIFIERS } from './styles';

describe('visualStyleToArtStyle', () => {
    it('maps every VISUAL_STYLES key to a real prompt-modifier entry', () => {
        for (const key of Object.keys(VISUAL_STYLES)) {
            const artStyle = visualStyleToArtStyle(key);
            // The mapped name must exist in BOTH prompt modifier tables,
            // otherwise image/video generation silently falls back to Cinematic.
            expect(IMAGE_STYLE_MODIFIERS[artStyle], `IMAGE_STYLE_MODIFIERS missing "${artStyle}" (from ${key})`).toBeDefined();
            expect(VIDEO_STYLE_MODIFIERS[artStyle], `VIDEO_STYLE_MODIFIERS missing "${artStyle}" (from ${key})`).toBeDefined();
        }
    });

    it('covers every VisualStyleKey in the map (exhaustive)', () => {
        expect(Object.keys(VISUAL_STYLE_ART_MAP).sort()).toEqual(Object.keys(VISUAL_STYLES).sort());
    });

    it('passes through legacy art-style names unchanged', () => {
        expect(visualStyleToArtStyle('Cinematic')).toBe('Cinematic');
        expect(visualStyleToArtStyle('Pop Music Video')).toBe('Pop Music Video');
        expect(visualStyleToArtStyle('Archival Documentary')).toBe('Archival Documentary');
    });

    it('falls back to Cinematic for empty values', () => {
        expect(visualStyleToArtStyle(undefined)).toBe('Cinematic');
        expect(visualStyleToArtStyle(null)).toBe('Cinematic');
        expect(visualStyleToArtStyle('')).toBe('Cinematic');
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @studio/shared exec vitest run src/constants/visualStyles.test.ts`
Expected: FAIL — `visualStyleToArtStyle` is not exported.

- [ ] **Step 3: Implement the mapping**

Append to `shared/src/constants/visualStyles.ts` (after line 153 `export type VisualStyleKey …`):

```ts
/**
 * Canonical mapping from UI style keys (VISUAL_STYLES ids) to the art-style
 * names used by the prompt layer (IMAGE_STYLE_MODIFIERS / STYLE_DEFAULTS /
 * styleEnhancements). Without this, an id like "ANIME" misses every prompt
 * table and image generation silently falls back to Cinematic.
 */
export const VISUAL_STYLE_ART_MAP: Record<VisualStyleKey, string> = {
    CINEMATIC: 'Cinematic',
    NOIR: 'Film Noir',
    COMIC: 'Comic Book',
    ANIME: 'Anime / Manga',
    WATERCOLOR: 'Watercolor',
    OIL_PAINTING: 'Oil Painting',
    CYBERPUNK: 'Cyberpunk',
    DARK_FANTASY: 'Dark Fantasy',
    PHOTOREALISTIC: 'Photorealistic',
    PIXEL_ART: 'Pixel Art',
    MINIMALIST: 'Minimalist / Tutorial',
    SURREALIST: 'Surrealist',
};

/**
 * Resolve any stored style value to an art-style prompt name.
 * - VisualStyleKey ("ANIME") → mapped name ("Anime / Manga")
 * - legacy art-style names ("Cinematic", "Pop Music Video") → unchanged
 * - null/undefined/empty → "Cinematic"
 */
export function visualStyleToArtStyle(style: string | null | undefined): string {
    if (!style) return 'Cinematic';
    return VISUAL_STYLE_ART_MAP[style as VisualStyleKey] ?? style;
}
```

In `shared/src/constants/styles.ts`:
1. Add `"Film Noir",` to the `ART_STYLES` array (after `"Cinematic",` on line 6).
2. Add to `IMAGE_STYLE_MODIFIERS` (after the `Cinematic` entry):

```ts
  "Film Noir":
    "Film noir style, black and white, high contrast, dramatic shadows, venetian blind lighting, 1940s detective movie aesthetic, moody atmosphere",
```

3. Add to `VIDEO_STYLE_MODIFIERS` (after the `Cinematic` entry):

```ts
  "Film Noir":
    "Film noir scene, black and white, drifting cigarette smoke, rain on windows, hard key light, deep shadows, slow dolly movement",
```

In `shared/src/services/prompt/imageStyleGuide.ts`, add to `STYLE_DEFAULTS` (after the `cinematic` entry, ~line 84):

```ts
  "film noir": {
    lighting: { source: "venetian blind slats", quality: "hard high-contrast", direction: "side-lit" },
    color_palette: ["true black", "silver gray", "bright white highlights"],
    textures: ["35mm film grain", "cigarette smoke haze"],
    effects: ["deep shadows", "rain-streaked glass"],
    camera: { lens: "35mm", depth_of_field: "deep", focus: "subject" },
    composition: { shot_type: "medium shot", camera_angle: "low angle", framing: "dutch angle" },
    mood: "brooding noir",
  },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @studio/shared exec vitest run src/constants/visualStyles.test.ts src/services/prompt/imageStyleGuide.test.ts`
Expected: PASS (including the pre-existing imageStyleGuide tests).

- [ ] **Step 5: Commit**

```bash
git add shared/src/constants/visualStyles.ts shared/src/constants/visualStyles.test.ts shared/src/constants/styles.ts shared/src/services/prompt/imageStyleGuide.ts
git commit -m "feat(styles): canonical VisualStyleKey to art-style mapping + Film Noir prompt support"
```

---

### Task 2: `PipelineRequest.visualStyle` threading in format pipelines

**Files:**
- Modify: `shared/src/services/pipelines/formatRouter.ts` (PipelineRequest, lines 19–27)
- Modify: `shared/src/services/pipelines/BasePipeline.ts` (`getVisualStyle`, lines 680–682)
- Modify: `shared/src/services/pipelines/musicVideo.ts` (`getVisualStyle` override, lines 86–88)
- Modify: `shared/src/services/pipelines/movieAnimation.ts` (`pipelineOptions`, line 81)
- Test: `shared/src/services/pipelines/visualStyleRequest.test.ts`

**Interfaces:**
- Consumes: `PipelineRequest` (formatRouter.ts), `PipelineContext` (BasePipeline.ts — `ctx.request` is the `PipelineRequest`).
- Produces: `PipelineRequest.visualStyle?: string` — an ART-STYLE STRING (already converted by the UI via `visualStyleToArtStyle`, e.g. `'Anime / Manga'`), NOT a `VisualStyleKey`. `BasePipeline.getVisualStyle(ctx, i)` returns `ctx.request.visualStyle ?? this.config.visualStyle`. Task 4's `useFormatPipeline` relies on this exact field name.

- [ ] **Step 1: Write the failing test**

Create `shared/src/services/pipelines/visualStyleRequest.test.ts`:

```ts
/**
 * PipelineRequest.visualStyle override resolution.
 *
 * getVisualStyle is protected and only reads ctx.request, so we call it
 * through an `any` cast with a stub context — no pipeline execution needed.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../infrastructure/logger', async () =>
  (await import('../infrastructure/loggerTestMock')).createLoggerModuleMock()
);
vi.mock('../ai/apiClient', () => ({
  GEMINI_API_KEY: 'test-key',
  MODELS: { TEXT: 'gemini-test' },
  ai: {},
}));

import { ShortsPipeline } from './shorts';
import { MusicVideoPipeline } from './musicVideo';

const ctxWith = (request: Record<string, unknown>) => ({ request }) as never;

describe('PipelineRequest.visualStyle override', () => {
  it('BasePipeline prefers request.visualStyle over the format default', () => {
    const p = new ShortsPipeline();
    expect((p as any).getVisualStyle(ctxWith({ visualStyle: 'Anime / Manga' }), 0)).toBe('Anime / Manga');
  });

  it('BasePipeline falls back to the format default when absent', () => {
    const p = new ShortsPipeline();
    expect((p as any).getVisualStyle(ctxWith({}), 0)).toBe('Fast-Paced Vertical');
  });

  it('MusicVideoPipeline prefers explicit style over genre-derived style', () => {
    const p = new MusicVideoPipeline();
    expect((p as any).getVisualStyle(ctxWith({ visualStyle: 'Film Noir', genre: 'Rock' }), 0)).toBe('Film Noir');
    expect((p as any).getVisualStyle(ctxWith({ genre: 'Rock' }), 0)).toBe('Rock Music Video');
  });
});
```

Note: if importing `ShortsPipeline`/`MusicVideoPipeline` pulls transitive modules that fail without more mocks, copy exactly the additional `vi.mock` blocks from the top of `shared/src/services/pipelines/shorts.test.ts` — those tests already construct these pipelines under vitest.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @studio/shared exec vitest run src/services/pipelines/visualStyleRequest.test.ts`
Expected: FAIL — override test gets `'Fast-Paced Vertical'` instead of `'Anime / Manga'` (field ignored).

- [ ] **Step 3: Implement the threading**

`shared/src/services/pipelines/formatRouter.ts` — add to `PipelineRequest` (after `genre?: string;`):

```ts
  /**
   * User-selected art-style prompt name (e.g. "Anime / Manga"), already
   * resolved from a VisualStyleKey by the UI (visualStyleToArtStyle).
   * When absent, each format's config.visualStyle default applies.
   */
  visualStyle?: string;
```

`shared/src/services/pipelines/BasePipeline.ts` — replace the `getVisualStyle` body (line 680–682):

```ts
  protected getVisualStyle(ctx: PipelineContext, _sceneIndex: number): string {
    return ctx.request.visualStyle ?? this.config.visualStyle;
  }
```

`shared/src/services/pipelines/musicVideo.ts` — replace the override (lines 86–88):

```ts
  protected getVisualStyle(ctx: PipelineContext, _sceneIndex: number): string {
    return ctx.request.visualStyle ?? `${ctx.request.genre ?? 'Pop'} Music Video`;
  }
```

`shared/src/services/pipelines/movieAnimation.ts` — line 81, replace `visualStyle: 'Cinematic',` with:

```ts
        visualStyle: request.visualStyle ?? 'Cinematic',
```

- [ ] **Step 4: Run the pipeline test suite**

Run: `pnpm --filter @studio/shared exec vitest run src/services/pipelines/`
Expected: PASS — new file green, all existing per-format pipeline tests unchanged (they pass no `visualStyle`, so config defaults still apply).

- [ ] **Step 5: Commit**

```bash
git add shared/src/services/pipelines/formatRouter.ts shared/src/services/pipelines/BasePipeline.ts shared/src/services/pipelines/musicVideo.ts shared/src/services/pipelines/movieAnimation.ts shared/src/services/pipelines/visualStyleRequest.test.ts
git commit -m "feat(pipelines): user-selected visualStyle on PipelineRequest overrides format defaults"
```

---

### Task 3: Reusable `StyleTileGallery` component

**Files:**
- Create: `frontend/components/creation/StyleTileGallery.tsx`
- Modify: `frontend/components/story/StyleSelector.tsx` (replace local `getStyleGradient`, lines 399–416)
- Test: `frontend/components/creation/StyleTileGallery.test.tsx`

**Interfaces:**
- Consumes: `VISUAL_STYLES`, `VisualStyleKey` from `@/constants/visualStyles` (resolves to shared).
- Produces: `export function StyleTileGallery(props: { selectedStyle: VisualStyleKey; onSelectStyle: (style: VisualStyleKey) => void; label?: string; disabled?: boolean }): JSX.Element` and `export function getStyleGradient(styleId: string): string`. Tiles carry `aria-pressed` + `data-style-id` for tests. Tasks 4–5 import both from `@/components/creation/StyleTileGallery`.

- [ ] **Step 1: Write the failing test**

Create `frontend/components/creation/StyleTileGallery.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StyleTileGallery } from './StyleTileGallery';
import { VISUAL_STYLES } from '@/constants/visualStyles';

describe('StyleTileGallery', () => {
    it('renders one tile per visual style', () => {
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={() => {}} />);
        for (const style of Object.values(VISUAL_STYLES)) {
            expect(screen.getByText(style.name)).toBeInTheDocument();
        }
    });

    it('marks the selected tile pressed and fires onSelectStyle on click', () => {
        const onSelect = vi.fn();
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={onSelect} />);
        const anime = screen.getByRole('button', { name: /anime/i });
        expect(anime).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(anime);
        expect(onSelect).toHaveBeenCalledWith('ANIME');
        const cinematic = screen.getByRole('button', { name: /^cinematic$/i });
        expect(cinematic).toHaveAttribute('aria-pressed', 'true');
    });

    it('does not fire when disabled', () => {
        const onSelect = vi.fn();
        render(<StyleTileGallery selectedStyle="CINEMATIC" onSelectStyle={onSelect} disabled />);
        fireEvent.click(screen.getByRole('button', { name: /anime/i }));
        expect(onSelect).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @studio/frontend exec vitest run components/creation/StyleTileGallery.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the component**

Create `frontend/components/creation/StyleTileGallery.tsx`:

```tsx
/**
 * StyleTileGallery — compact visual-style tile grid used at creation entry
 * (FormatSelector, IdeaView) so users lock a style BEFORE agents run.
 * Full-page StyleSelector (breakdown step) remains for later adjustments.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { VISUAL_STYLES, type VisualStyleKey } from '@/constants/visualStyles';

/** Gradient fallbacks per style id — shared with StyleSelector. */
export function getStyleGradient(styleId: string): string {
    const gradients: Record<string, string> = {
        CINEMATIC: 'bg-gradient-to-br from-amber-900/40 to-slate-900/60',
        NOIR: 'bg-gradient-to-br from-zinc-700 to-black',
        COMIC: 'bg-gradient-to-br from-red-500/30 to-yellow-500/30',
        ANIME: 'bg-gradient-to-br from-pink-500/30 to-blue-500/30',
        WATERCOLOR: 'bg-gradient-to-br from-blue-300/30 to-pink-300/30',
        OIL_PAINTING: 'bg-gradient-to-br from-amber-700/40 to-rose-800/40',
        CYBERPUNK: 'bg-gradient-to-br from-purple-600/40 to-cyan-500/40',
        DARK_FANTASY: 'bg-gradient-to-br from-slate-800 to-purple-950',
        PHOTOREALISTIC: 'bg-gradient-to-br from-emerald-800/30 to-blue-800/30',
        PIXEL_ART: 'bg-gradient-to-br from-green-500/30 to-blue-500/30',
        MINIMALIST: 'bg-gradient-to-br from-zinc-200/20 to-zinc-400/20',
        SURREALIST: 'bg-gradient-to-br from-orange-500/30 to-indigo-600/40',
    };
    return gradients[styleId] || 'bg-gradient-to-br from-zinc-700 to-zinc-900';
}

export interface StyleTileGalleryProps {
    selectedStyle: VisualStyleKey;
    onSelectStyle: (style: VisualStyleKey) => void;
    label?: string;
    disabled?: boolean;
}

export function StyleTileGallery({
    selectedStyle,
    onSelectStyle,
    label = 'Visual Style',
    disabled = false,
}: StyleTileGalleryProps) {
    const styles = Object.values(VISUAL_STYLES);

    return (
        <div>
            <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-[11px] font-medium tracking-[0.15em] uppercase text-zinc-500">
                    {label}
                </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {styles.map((style) => {
                    const isSelected = selectedStyle === style.id;
                    return (
                        <button
                            key={style.id}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={style.name}
                            data-style-id={style.id}
                            onClick={() => !disabled && onSelectStyle(style.id as VisualStyleKey)}
                            disabled={disabled}
                            className={`
                                group relative overflow-hidden rounded-sm text-left
                                transition-all duration-200
                                disabled:opacity-40 disabled:cursor-not-allowed
                                ${isSelected
                                    ? 'border-2 border-blue-500 ring-1 ring-blue-500/20'
                                    : 'border border-zinc-800 hover:border-zinc-600'
                                }
                            `}
                        >
                            <div className={`aspect-video relative ${getStyleGradient(style.id)}`}>
                                {style.sampleImage && (
                                    <img
                                        src={style.sampleImage}
                                        alt=""
                                        className="absolute inset-0 w-full h-full object-cover"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                )}
                                <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/85 to-transparent">
                                    <span className="text-[11px] font-medium text-zinc-100 leading-tight">
                                        {style.name}
                                    </span>
                                </div>
                                {isSelected && (
                                    <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-sm bg-blue-500 flex items-center justify-center">
                                        <Check className="w-3 h-3 text-white" />
                                    </div>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

export default StyleTileGallery;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @studio/frontend exec vitest run components/creation/StyleTileGallery.test.tsx`
Expected: PASS.

- [ ] **Step 5: DRY — StyleSelector reuses the gradient map**

In `frontend/components/story/StyleSelector.tsx`:
1. Add import: `import { getStyleGradient } from '@/components/creation/StyleTileGallery';`
2. Delete the local `function getStyleGradient(...)` (lines 399–416). All existing call sites keep working.

Run: `pnpm --filter @studio/frontend exec vitest run components/story/StoryWorkspace.test.tsx`
Expected: PASS (StyleSelector renders inside StoryWorkspace tests).

- [ ] **Step 6: Commit**

```bash
git add frontend/components/creation/StyleTileGallery.tsx frontend/components/creation/StyleTileGallery.test.tsx frontend/components/story/StyleSelector.tsx
git commit -m "feat(creation): reusable StyleTileGallery for pre-flight style selection"
```

---

### Task 4: FormatSelector gallery + useFormatPipeline threading

**Files:**
- Modify: `frontend/components/video-production/FormatSelector.tsx`
- Modify: `frontend/hooks/useFormatPipeline.ts`
- Modify: `frontend/components/story/StoryWorkspace/index.tsx` (FormatSelector call site, lines 650–659)
- Test: `frontend/hooks/useFormatPipeline.test.tsx`

**Interfaces:**
- Consumes: `StyleTileGallery` + `VisualStyleKey` (Task 3), `visualStyleToArtStyle` (Task 1), `PipelineRequest.visualStyle` (Task 2).
- Produces:
  - `FormatSelectorProps` gains `selectedStyle: VisualStyleKey; onStyleSelect: (style: VisualStyleKey) => void;`
  - `UseFormatPipelineReturn` gains `visualStyle: VisualStyleKey; setVisualStyle: (style: VisualStyleKey) => void;` (default `'CINEMATIC'`; `reset()` restores it).
  - `execute()` dispatches with `visualStyle: visualStyleToArtStyle(visualStyle)`.

- [ ] **Step 1: Write the failing hook test**

Create `frontend/hooks/useFormatPipeline.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const dispatchMock = vi.fn().mockResolvedValue({ success: true });

vi.mock('@/services/pipelines/formatRouter', () => ({
    formatRouter: { dispatch: (...args: unknown[]) => dispatchMock(...args) },
}));
vi.mock('@/services/pipelines/registerFormatPipelines', () => ({
    registerAllFormatPipelines: vi.fn(),
}));

import { useFormatPipeline } from './useFormatPipeline';

describe('useFormatPipeline visual style', () => {
    beforeEach(() => dispatchMock.mockClear());

    it('defaults to CINEMATIC and dispatches the converted art style', async () => {
        const { result } = renderHook(() => useFormatPipeline());
        expect(result.current.visualStyle).toBe('CINEMATIC');

        act(() => {
            result.current.setFormat('documentary');
            result.current.setIdea('The hidden life of spiders');
            result.current.setVisualStyle('ANIME');
        });
        await act(async () => {
            await result.current.execute('user-1', 'proj-1');
        });

        expect(dispatchMock).toHaveBeenCalledTimes(1);
        expect(dispatchMock.mock.calls[0]![0]).toMatchObject({
            formatId: 'documentary',
            idea: 'The hidden life of spiders',
            visualStyle: 'Anime / Manga',
        });
    });

    it('reset restores the default style', () => {
        const { result } = renderHook(() => useFormatPipeline());
        act(() => result.current.setVisualStyle('NOIR'));
        expect(result.current.visualStyle).toBe('NOIR');
        act(() => result.current.reset());
        expect(result.current.visualStyle).toBe('CINEMATIC');
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @studio/frontend exec vitest run hooks/useFormatPipeline.test.tsx`
Expected: FAIL — `visualStyle`/`setVisualStyle` undefined.

- [ ] **Step 3: Implement useFormatPipeline changes**

In `frontend/hooks/useFormatPipeline.ts`:

1. Add imports:
```ts
import { visualStyleToArtStyle, type VisualStyleKey } from '@/constants/visualStyles';
```
2. In `UseFormatPipelineReturn` (after `setIdea`):
```ts
  visualStyle: VisualStyleKey;
  setVisualStyle: (style: VisualStyleKey) => void;
```
3. In the hook body (after `const [idea, setIdea] = useState('');`):
```ts
  const [visualStyle, setVisualStyle] = useState<VisualStyleKey>('CINEMATIC');
```
4. In `execute()`, add to the `formatRouter.dispatch` request object (after `genre: selectedGenre ?? undefined,`):
```ts
          visualStyle: visualStyleToArtStyle(visualStyle),
```
   and add `visualStyle` to the `useCallback` dependency array.
5. In `reset()` add `setVisualStyle('CINEMATIC');` after `setIdea('');`.
6. Return `visualStyle, setVisualStyle,` from the hook (next to `setIdea`).

- [ ] **Step 4: Run hook test to verify it passes**

Run: `pnpm --filter @studio/frontend exec vitest run hooks/useFormatPipeline.test.tsx`
Expected: PASS.

- [ ] **Step 5: Embed the gallery in FormatSelector**

In `frontend/components/video-production/FormatSelector.tsx`:

1. Add imports:
```ts
import { StyleTileGallery } from '@/components/creation/StyleTileGallery';
import type { VisualStyleKey } from '@/constants/visualStyles';
```
2. Extend props:
```ts
export interface FormatSelectorProps {
  selectedFormat: VideoFormat | null;
  onFormatSelect: (format: VideoFormat) => void;
  selectedGenre: string | null;
  onGenreSelect: (genre: string) => void;
  idea: string;
  onIdeaChange: (idea: string) => void;
  selectedStyle: VisualStyleKey;
  onStyleSelect: (style: VisualStyleKey) => void;
  onExecute: () => void;
  isProcessing?: boolean;
}
```
   and destructure `selectedStyle, onStyleSelect` in the component.
3. Insert the gallery between the Genre block (`</AnimatePresence>`, line 199) and the Idea Input `<div className="mb-8">` (line 202) — only once a format is chosen, mirroring the genre reveal:
```tsx
        {/* Visual Style - shown once a format is selected, so the look is locked before agents run */}
        <AnimatePresence>
          {selectedFormat && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="mb-8"
            >
              <StyleTileGallery
                selectedStyle={selectedStyle}
                onSelectStyle={onStyleSelect}
                disabled={isProcessing}
              />
            </motion.div>
          )}
        </AnimatePresence>
```
4. In `frontend/components/story/StoryWorkspace/index.tsx`, at the `<FormatSelector` call site (line 650), add:
```tsx
                            selectedStyle={fpHook.visualStyle}
                            onStyleSelect={fpHook.setVisualStyle}
```
   (`fpHook` is the `UseFormatPipelineReturn` — the new fields exist after step 3.)

- [ ] **Step 6: Run the frontend suite for touched areas**

Run: `pnpm --filter @studio/frontend exec vitest run components/video-production/FormatSelector.test.ts components/story/StoryWorkspace.test.tsx hooks/useFormatPipeline.test.tsx`
Expected: PASS. If `StoryWorkspace.test.tsx` builds a mock `formatPipelineHook` object, add `visualStyle: 'CINEMATIC', setVisualStyle: () => {}` to that mock — the type now requires them.

- [ ] **Step 7: Commit**

```bash
git add frontend/components/video-production/FormatSelector.tsx frontend/hooks/useFormatPipeline.ts frontend/hooks/useFormatPipeline.test.tsx frontend/components/story/StoryWorkspace/index.tsx
git commit -m "feat(entry): style tile gallery in FormatSelector, threaded into format pipeline requests"
```

---

### Task 5: IdeaView gallery + interactive story path wiring

**Files:**
- Modify: `frontend/components/story/IdeaView.tsx`
- Modify: `frontend/components/story/StoryWorkspace/index.tsx` (`onGenerateIdea` prop, lines 50, 628, 683)
- Modify: `frontend/screens/StoryPanel.tsx` (`onGenerateIdea` handler line 361–365; `handleFormatExecute` movie branch lines 139–145)
- Modify: `frontend/hooks/useStoryGeneration/index.ts` (art-style conversion at image call sites: lines 532, 569, 972, 1274, 1768)
- Test: `frontend/components/story/IdeaView.test.tsx`

**Interfaces:**
- Consumes: `StyleTileGallery` (Task 3), `visualStyleToArtStyle` (Task 1), existing `updateVisualStyle(style: string)` from `useStorySettings`.
- Produces: `IdeaViewProps.onGenerate: (topic: string, genre: string, visualStyle: VisualStyleKey) => void` (was 2-arg). `StoryWorkspaceProps.onGenerateIdea?: (topic: string, genre: string, visualStyle: VisualStyleKey) => void`. Story state `visualStyle` continues to store the `VisualStyleKey` (e.g. `'ANIME'`) — conversion to art style happens only at image-generation call sites via `visualStyleToArtStyle`.

- [ ] **Step 1: Write the failing test**

Create `frontend/components/story/IdeaView.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IdeaView } from './IdeaView';

vi.mock('@/i18n/useLanguage', () => ({
    useLanguage: () => ({ t: (key: string) => key, isRTL: false }),
}));

describe('IdeaView pre-flight style selection', () => {
    it('submits topic, genre, and default CINEMATIC style', () => {
        const onGenerate = vi.fn();
        render(<IdeaView onGenerate={onGenerate} />);
        fireEvent.change(screen.getByPlaceholderText('story.placeholderStory'), {
            target: { value: 'A robot learns to paint' },
        });
        fireEvent.submit(screen.getByRole('button', { name: /story.beginStory/i }));
        expect(onGenerate).toHaveBeenCalledWith('A robot learns to paint', 'Drama', 'CINEMATIC');
    });

    it('submits the picked style', () => {
        const onGenerate = vi.fn();
        render(<IdeaView onGenerate={onGenerate} />);
        fireEvent.change(screen.getByPlaceholderText('story.placeholderStory'), {
            target: { value: 'A noir detective tale' },
        });
        fireEvent.click(screen.getByRole('button', { name: /film noir/i }));
        fireEvent.submit(screen.getByRole('button', { name: /story.beginStory/i }));
        expect(onGenerate).toHaveBeenCalledWith('A noir detective tale', 'Drama', 'NOIR');
    });
});
```

(If `fireEvent.submit` on the button doesn't trigger the form in jsdom, use `fireEvent.click` on the submit button instead — it is `type="submit"` inside the form.)

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @studio/frontend exec vitest run components/story/IdeaView.test.tsx`
Expected: FAIL — `onGenerate` called with 2 args / no Film Noir tile.

- [ ] **Step 3: Implement IdeaView changes**

In `frontend/components/story/IdeaView.tsx`:

1. Add imports:
```ts
import { StyleTileGallery } from '@/components/creation/StyleTileGallery';
import type { VisualStyleKey } from '@/constants/visualStyles';
```
2. Change the props interface:
```ts
interface IdeaViewProps {
    initialTopic?: string;
    onGenerate: (topic: string, genre: string, visualStyle: VisualStyleKey) => void;
    onApplyTemplate?: (state: Partial<StoryState>) => void;
    isProcessing?: boolean;
}
```
3. Add state next to `genre` (line 55):
```ts
    const [visualStyle, setVisualStyle] = useState<VisualStyleKey>('CINEMATIC');
```
4. Update `handleSubmit`:
```ts
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (topic.trim() && !isProcessing) {
            onGenerate(topic.trim(), genre, visualStyle);
        }
    };
```
5. Insert the gallery between the Genre Selection block and the Submit block (after the genre `</div>` closing at line 256):
```tsx
                    {/* Visual Style — locked before agents run */}
                    <StyleTileGallery
                        selectedStyle={visualStyle}
                        onSelectStyle={setVisualStyle}
                        label={t('story.visualStyle')}
                        disabled={isProcessing}
                    />
```

- [ ] **Step 4: Thread the new signature through StoryWorkspace and StoryPanel**

In `frontend/components/story/StoryWorkspace/index.tsx`:

1. Add to imports (top of file, alongside other type imports): `import type { VisualStyleKey } from '@/constants/visualStyles';` — the file already imports `AspectRatioId`/`VisualStyleKey` for StyleSelector; if `VisualStyleKey` is already imported, skip.
2. Line 50: `onGenerateIdea?: (topic: string, genre: string, visualStyle: VisualStyleKey) => void;`
3. Lines 628 and 683: `onGenerate={(topic, genre, visualStyle) => onGenerateIdea?.(topic, genre, visualStyle)}`

In `frontend/screens/StoryPanel.tsx`:

1. `onGenerateIdea` handler (lines 361–365):
```tsx
        onGenerateIdea={(storyTopic, genre, visualStyle) => {
          onSetStoryInitialTopic(storyTopic);
          storyHook.updateGenre(genre);
          storyHook.updateVisualStyle(visualStyle);
          storyHook.generateBreakdown(storyTopic, genre);
        }}
```
2. `handleFormatExecute` movie-animation branch (lines 139–145) — commit the FormatSelector-picked style too:
```ts
    if (formatPipelineHook.selectedFormat === 'movie-animation') {
      const idea = formatPipelineHook.idea || storyInitialTopic || topic || '';
      const genre = formatPipelineHook.selectedGenre || 'Drama';
      onSetStoryInitialTopic(idea);
      storyHook.updateGenre(genre);
      storyHook.updateVisualStyle(formatPipelineHook.visualStyle);
      storyHook.generateBreakdown(idea, genre);
    } else {
```
   (No other lines in that function change.)

- [ ] **Step 5: Convert stored style keys at image call sites (bug fix)**

In `frontend/hooks/useStoryGeneration/index.ts`:

1. Add import: `import { visualStyleToArtStyle } from '@/constants/visualStyles';`
2. Replace each of these expressions (they all currently read `state.visualStyle || 'Cinematic'`):
   - line 532 (`enrichCharactersWithCoreAnchors(...)` arg): `visualStyleToArtStyle(state.visualStyle)`
   - line 569 (`generateCharacterReference(...)` arg): `visualStyleToArtStyle(state.visualStyle)`
   - line 972 (`const style = state.visualStyle || 'Cinematic';` in `generateVisuals`): `const style = visualStyleToArtStyle(state.visualStyle);`
   - line 1274 (same pattern in the regenerate/animate path): `const style = visualStyleToArtStyle(state.visualStyle);`
   - line 1768 (same pattern): `visualStyleToArtStyle(state.visualStyle)`

   Search the file for `state.visualStyle || 'Cinematic'` — replace ALL occurrences; the helper handles null → `'Cinematic'` and passes legacy `'Cinematic'` strings through unchanged, so behavior for existing sessions is identical while `'ANIME'`-style keys now resolve to real prompt modifiers instead of silently falling back to Cinematic.

- [ ] **Step 6: Run the story-surface tests**

Run: `pnpm --filter @studio/frontend exec vitest run components/story/IdeaView.test.tsx components/story/StoryWorkspace.test.tsx`
Expected: PASS. If StoryWorkspace tests stub `onGenerateIdea`, the widened signature is backward-compatible (extra arg ignored by stubs).

- [ ] **Step 7: Commit**

```bash
git add frontend/components/story/IdeaView.tsx frontend/components/story/IdeaView.test.tsx frontend/components/story/StoryWorkspace/index.tsx frontend/screens/StoryPanel.tsx frontend/hooks/useStoryGeneration/index.ts
git commit -m "feat(story): pick visual style at idea entry; resolve style keys to art styles at image call sites"
```

---

### Task 6: Full verification pass

**Files:** none created — verification only.

- [ ] **Step 1: Full frontend + shared test suites**

Run: `pnpm --filter @studio/shared exec vitest run`
Expected: PASS (baseline before this work: ~438+ shared tests; all green plus new ones).

Run: `pnpm --filter @studio/frontend exec vitest run`
Expected: PASS (44+ frontend tests plus new ones).

- [ ] **Step 2: Type check against baselines**

Run: `pnpm --filter @studio/shared exec tsc --noEmit; echo "exit: $?"`
Expected: the same 12 pre-existing errors as on `master` before this work — count with `pnpm --filter @studio/shared exec tsc --noEmit 2>&1 | grep -c "error TS"`. No NEW errors in files touched by this plan.

Run: `pnpm --filter @studio/frontend build`
Expected: build succeeds.

- [ ] **Step 3: Manual smoke (optional but recommended)**

`pnpm run dev`, open a story project (`/projects/:id/story`):
1. FormatSelector shows the style gallery once a format is picked; Start Production disabled until description written (pre-existing behavior).
2. Pick "movie-animation" → IdeaView shows genre chips AND style tiles; Begin Story starts breakdown, and the breakdown → style sub-tab shows the SAME style pre-selected (state committed at entry).

- [ ] **Step 4: Final commit (only if fixes were needed)**

```bash
git add -A
git commit -m "fix(entry): verification-pass fixes for pre-flight style selection"
```

---

## Design decisions log (for reviewers)

- **Style state vocabulary:** format pipelines receive a prompt-ready art-style string (converted at UI boundary in `useFormatPipeline`); interactive story keeps `VisualStyleKey` in state (the StyleSelector sub-tab already stores keys) and converts at image call sites. One converter, `visualStyleToArtStyle`, both directions of legacy data safe (pass-through).
- **Default pre-selected style (CINEMATIC)** instead of forcing a choice: description remains the only hard gate (existing `canExecute` behavior), so the new step never blocks a user who doesn't care — matching Google Flow, where a style is optional but visible.
- **The breakdown-step StyleSelector stays** — it becomes "adjust style before visuals" instead of "first chance to pick," and its default-commit fallback (`StoryWorkspace/index.tsx:1351`) is now rarely hit since entry commits a style.
- **`NOIR` was the only style with no prompt-layer counterpart** — added `Film Noir` entries rather than mapping it lossily onto Cinematic.
- **Out of scope:** chat-driven VideoProductionPanel (its topic arrives via chat, no gallery surface yet), aspect-ratio at entry, New Project wizard changes. Candidate follow-ups.
