/**
 * Story Tools — Pure Business Logic (Layer A)
 *
 * Extracted from storyTools.ts. Contains no side effects.
 */

import { type StoryModeState } from "../../types";
import { type ScreenplayScene } from "../../../../../types";

// ---------------------------------------------------------------------------
// Text processing helpers
// ---------------------------------------------------------------------------

export function stripMarkdown(text: string): string {
    return text
        .replace(/#{1,6}\s+/g, '')
        .replace(/\*\*([^*]*?)\*\*/g, '$1')
        .replace(/\*([^*]*?)\*/g, '$1')
        .replace(/`([^`]*?)`/g, '$1')
        .replace(/^\s*[-*+]\s+/gm, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

export function isSceneHeading(text: string): boolean {
    const trimmed = text.trim();
    return /^(INT\.|EXT\.)/i.test(trimmed)
        || trimmed.length > 30
        || trimmed.split(/\s+/).length > 4;
}

export function sanitizeDialogue(
    entries: Array<{ speaker: string; text: string }>
): Array<{ speaker: string; text: string }> {
    return entries
        .map(d => {
            if (!d.speaker || !d.text) return null;
            if (isSceneHeading(d.speaker)) {
                const rescuedText = d.text && d.text.trim().length > 5 ? d.text : d.speaker;
                return { speaker: 'Narrator', text: stripMarkdown(rescuedText) };
            }
            return d;
        })
        .filter((d): d is { speaker: string; text: string } => d !== null && d.text.trim().length > 0);
}

// ---------------------------------------------------------------------------
// Genre detection
// ---------------------------------------------------------------------------

export function detectGenreFromTopic(topic: string): string {
    const lower = topic.toLowerCase();
    if (/\b(horror|scary|terror|monster|ghost|haunted|nightmare)\b/.test(lower)) return 'Horror';
    if (/\b(comedy|funny|humor|laugh|joke|comic|parody|satire)\b/.test(lower)) return 'Comedy';
    if (/\b(romance|love|relationship|wedding|couple|heartbreak)\b/.test(lower)) return 'Romance';
    if (/\b(action|fight|battle|war|adventure|quest|hero|mission)\b/.test(lower)) return 'Action-Adventure';
    if (/\b(sci-fi|science fiction|space|future|robot|ai|alien|galaxy|cyberpunk)\b/.test(lower)) return 'Science Fiction';
    if (/\b(fantasy|magic|dragon|wizard|kingdom|mythical|legend|fairy)\b/.test(lower)) return 'Fantasy';
    if (/\b(thriller|mystery|detective|crime|suspect|murder|conspiracy|heist)\b/.test(lower)) return 'Thriller';
    if (/\b(animation|animated|cartoon|anime|pixar)\b/.test(lower)) return 'Animation';
    if (/\b(children|kids|family|fairy tale|bedtime)\b/.test(lower)) return 'Family';
    if (/\b(biography|biopic|true story|real events|history)\b/.test(lower)) return 'Biographical Drama';
    return 'Drama';
}

// ---------------------------------------------------------------------------
// Story quality scoring
// ---------------------------------------------------------------------------

export function scoreStoryQuality(state: StoryModeState): { score: number; suggestions: string[] } {
    const suggestions: string[] = [];
    let score = 100;

    if (!state.breakdown || state.breakdown.length < 80) {
        score -= 35;
        suggestions.push('Breakdown is too short. Regenerate with a more specific topic.');
    } else {
        const actCount = (
            state.breakdown.match(/(?:Act|Chapter|مشهد|الفصل)\s*[0-9\u0660-\u0669]+/gi) || []
        ).length;
        if (actCount < 3) {
            score -= 20;
            suggestions.push(`Only ${actCount} acts detected — story needs 3–5 distinct acts. Regenerate breakdown.`);
        }
        const avgWordsPerAct = state.breakdown.split(/\s+/).length / Math.max(actCount, 1);
        if (avgWordsPerAct < 15) {
            score -= 10;
            suggestions.push('Act descriptions are very brief. Consider a more detailed breakdown.');
        }
    }

    if (!state.screenplay || state.screenplay.length === 0) {
        if (state.currentStep !== 'breakdown') {
            score -= 30;
            suggestions.push('No screenplay yet. Call create_screenplay first.');
        }
    } else {
        if (state.screenplay.length < 3) {
            score -= 20;
            suggestions.push(`Only ${state.screenplay.length} scenes — minimum is 3. Regenerate screenplay.`);
        }
        const avgActionWords = state.screenplay.reduce(
            (sum, s) => sum + s.action.split(/\s+/).filter(Boolean).length, 0
        ) / state.screenplay.length;
        if (avgActionWords < 15) {
            score -= 15;
            suggestions.push('Scene action lines are too short. Regenerate screenplay with more vivid descriptions.');
        }
    }

    return { score: Math.max(0, score), suggestions };
}

// ---------------------------------------------------------------------------
// Screenplay scene mapping
// ---------------------------------------------------------------------------

export function mapScreenplayScenes(scenes: Array<{ heading: string; action: string; dialogue: Array<{ speaker: string; text: string }> }>): ScreenplayScene[] {
    return scenes.map((s, i) => ({
        id: `scene_${i}`,
        sceneNumber: i + 1,
        heading: s.heading,
        action: s.action,
        dialogue: sanitizeDialogue(s.dialogue),
        charactersPresent: [...new Set(
            s.dialogue.map(d => d.speaker).filter(sp => sp !== 'Narrator')
        )],
    }));
}

// ---------------------------------------------------------------------------
// Act counting from breakdown text
// ---------------------------------------------------------------------------

export function countActsFromBreakdown(breakdown: string): number {
    const actMarkers = breakdown.match(
        /(?:^|\n)\s*(?:مشهد|المشهد|SCENE|Act|Chapter|الفصل)\s*[0-9\u0660-\u0669\u06F0-\u06F9]+/gi
    );
    const listMarkers = !actMarkers?.length
        ? breakdown.match(/(?:^|\n)\s*[0-9\u0660-\u0669\u06F0-\u06F9]+[.\-)]/gm)
        : null;
    return Math.min(Math.max((actMarkers?.length || listMarkers?.length || 3), 3), 8);
}

// ---------------------------------------------------------------------------
// Emotional hooks extraction
// ---------------------------------------------------------------------------

export function extractEmotionalHooks(breakdown: string): string[] {
    const hookPattern = /(?:Emotional Hook|Hook|emotion)\s*:?\s*([^\n]{10,80})/gi;
    const hooks: string[] = [];
    let match;
    while ((match = hookPattern.exec(breakdown)) !== null) {
        hooks.push(match[1]!.trim());
    }
    return hooks;
}

// ---------------------------------------------------------------------------
// Voiceover map conversion
// ---------------------------------------------------------------------------

export function voiceoverMapToRecord(voiceoverMap: Map<string, string>): Record<string, string> {
    const voiceovers: Record<string, string> = {};
    voiceoverMap.forEach((script, sceneId) => { voiceovers[sceneId] = script; });
    return voiceovers;
}
