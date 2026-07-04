/**
 * Camera-Language Guard
 *
 * Spoken narration must never contain filmmaking vocabulary — screenplay
 * `action` lines and shot `description`s are written FOR the camera, while
 * voiceover text is written for the ear. These helpers detect camera/shot
 * terminology (English + Arabic) so LLM voiceover output can be validated,
 * and strip offending sentences from last-resort fallback text before it
 * reaches TTS.
 *
 * Detection is intentionally conservative: only unambiguous filmmaking
 * phrases match ("the camera zooms", "لقطة متوسطة"), so ordinary narration
 * ("a shot rang out", "she zooms past on her bike") passes untouched.
 * A sentence about a literal camera prop is an accepted false positive —
 * losing one fallback sentence is cheaper than speaking a shot list aloud.
 */

const CAMERA_PATTERNS: RegExp[] = [
    // English — camera as subject/device
    /\bcameras?\b/i,
    /\bthe lens\b/i,
    // English — shot-type compounds ("shot" alone is too ambiguous)
    /\b(?:extreme\s+)?close-?up\b/i,
    /\b(?:wide|medium|establishing|tracking|aerial|pov|crane|drone|two)[-\s]shot\b/i,
    /\bover-the-shoulder\b/i,
    // English — angles and moves
    /\b(?:low|high|dutch|eye-level)\s+angle\b/i,
    /\b(?:bird|worm)'?s-?eye\b/i,
    /\bzoom(?:s|ing)?\s+(?:in|out|into|onto)\b/i,
    /\bpan(?:s|ning)?\s+(?:across|over|to|left|right)\b/i,
    /\bdolly(?:ing)?\b/i,
    /\b(?:cut|cuts|cutting|smash cut|jump cut)\s+to\b/i,
    /\bfade(?:s|d)?\s+(?:in|out)\b/i,
    /\bframing\b/i,
    // Arabic — لقطة (shot/take), الكاميرا (camera), عدسة (lens)
    /لقطة|اللقطة|لقطات/,
    /كاميرا|الكاميرا/,
    /عدسة|العدسة/,
    // Arabic — camera angles: زاوية منخفضة/مرتفعة/عالية/واسعة, بزاوية
    /(?:من\s+)?زاوية\s+(?:منخفضة|مرتفعة|عالية|واسعة|مائلة)/,
    /بزاوية/,
    // Arabic — تقريب/تكبير الكاميرا style zoom phrases
    /تقريب\s+(?:بطيء|سريع|تدريجي)/,
];

/** True when the text contains unambiguous filmmaking vocabulary. */
export function containsCameraLanguage(text: string): boolean {
    if (!text) return false;
    return CAMERA_PATTERNS.some(pattern => pattern.test(text));
}

/**
 * Remove whole sentences that contain camera language, keeping the rest.
 * Supports English and Arabic sentence terminators. Returns '' when every
 * sentence is camera-directed — callers should then skip TTS for that text.
 */
export function removeCameraSentences(text: string): string {
    if (!text) return '';
    const sentences = text.match(/[^.!?؟…]+[.!?؟…]*/g) ?? [text];
    return sentences
        .map(s => s.trim())
        .filter(s => s.length > 0 && !containsCameraLanguage(s))
        .join(' ')
        .trim();
}
