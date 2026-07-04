/**
 * Story Pipeline — Narrator voiceover prompt builder
 *
 * Builds the prompt that writes the video's spoken narration. The narrator
 * speaks TO the audience ABOUT the subject (hook → escalating beats →
 * punchline) — it does NOT describe the footage. The screenplay scenes are
 * passed only as beat structure so each scene's narration lands on the right
 * visual. Pure module (no LLM calls) so the prompt contract is unit-testable.
 *
 * Follows the Gemini TTS prompting guide: English delivery markers even for
 * non-English scripts, short spoken sentences, and a self-check pass.
 */

/** Story-level context threaded into the narration so tone survives the hop. */
export interface VoiceoverStoryContext {
    /** The original story idea/concept as the user expressed it */
    concept?: string;
    /** Genre label (e.g. 'Documentary', 'Drama', 'Artistic short') */
    genre?: string;
    /** Overall tonal register (e.g. 'quiet, poetic, contemplative') */
    tone?: string;
}

/**
 * The non-negotiable narration rules. Exported so tests can assert the
 * contract is present in every generated prompt.
 */
export const VOICEOVER_CAMERA_BAN = `NARRATION CONTRACT:
1. You are speaking TO the audience ABOUT the subject — its story, its facts,
   its stakes, its meaning. You are NOT describing what is on screen.
2. NEVER describe the frame. Banned framings: "we see", "there appears",
   "the scene shows", "in front of us", "يظهر", "نرى أمامنا", "يبدو في المشهد".
3. NEVER use filmmaking vocabulary in any language: camera, shot, close-up,
   wide shot, zoom, pan, angle, frame, لقطة, زاوية, كاميرا, عدسة.
   You are the video's voice, not its cinematographer.
4. Scene 1 must OPEN WITH A HOOK — one arresting line that seizes attention
   before anything else is said.
5. The final scene must LAND A PUNCHLINE — one short, memorable closing line
   the viewer will repeat.
6. Write for the ear: short spoken sentences, one idea per sentence,
   2-4 sentences per scene.
7. Keep ONE consistent narrator voice across all scenes — each scene's
   narration must flow from the previous one as a single continuous piece.`;

const DELIVERY_MARKER_GUIDE = `DELIVERY MARKERS — Insert these where appropriate for natural spoken pacing
(always write the markers themselves in English, even when the script is not):
- [pause: beat] — After a dramatic reveal or scene transition
- [pause: long] — Before a climactic moment
- [emphasis]key phrase[/emphasis] — On the hook, the punchline, and emotionally charged words
- [rising-tension]text[/rising-tension] — When intensity builds (chase, confrontation, countdown)
- [slow]text[/slow] — For solemn, reflective, or awe-inspiring moments
- [whisper]text[/whisper] — For secrets, danger, or intimacy
- [breath] — Before a long emotional passage`;

const EXAMPLE_AR = `EXAMPLE (subject: a spider — notice it speaks ABOUT the spider to the viewer, never about any image):
"[emphasis]صياد سريع لا يرحم.[/emphasis] العنكبوت أحد أخطر الصيادين في عالم الحشرات. [pause: beat] ثمان أرجل وثمان عيون تراقب كل حركة. عندما تهتز الشبكة، يعرف الصياد أن العشاء قد وصل. [slow]لكن أخطر سلاح يملكه… هو الصبر.[/slow]"
And a punchline for a final scene:
"[pause: long] إنه صياد لا يرى ضحاياه… [whisper]إلا بعد فوات الأوان.[/whisper]"`;

const EXAMPLE_EN = `EXAMPLE (subject: a spider — notice it speaks ABOUT the spider to the viewer, never about any image):
"[emphasis]A swift, merciless hunter.[/emphasis] The spider is one of the deadliest predators in the insect world. [pause: beat] Eight legs. Eight eyes. Nothing moves without being watched. When the web trembles, the hunter knows dinner has arrived. [slow]But its deadliest weapon… is patience.[/slow]"
And a punchline for a final scene:
"[pause: long] A hunter whose victims never see it… [whisper]until it is far too late.[/whisper]"`;

function buildStoryContextBlock(storyContext?: VoiceoverStoryContext): string {
    const lines: string[] = [];
    if (storyContext?.concept?.trim()) lines.push(`Subject / concept: ${storyContext.concept.trim()}`);
    if (storyContext?.genre?.trim()) lines.push(`Genre: ${storyContext.genre.trim()}`);
    if (storyContext?.tone?.trim()) lines.push(`Tone: ${storyContext.tone.trim()}`);
    if (lines.length === 0) return '';

    return `STORY CONTEXT:
${lines.join('\n')}
Match the register to the genre: documentary/educational → vivid facts, real
stakes, awe; story/drama → narrative with emotional build; artistic → poetic
but still ABOUT the subject, never about the imagery.

`;
}

/**
 * Build the narrator voiceover prompt for a batch of scene descriptions.
 *
 * @param sceneDescriptions - Pre-formatted per-scene blocks (id, heading, action, mood)
 * @param language - Target narration language ('ar' | 'en'); defaults to English
 * @param storyContext - Story concept/genre/tone so the narration keeps the story's register
 * @param strict - Appends a stronger warning; used on retry after a contract violation
 */
export function buildVoiceoverPrompt(
    sceneDescriptions: string,
    language?: 'ar' | 'en',
    storyContext?: VoiceoverStoryContext,
    strict = false,
): string {
    const languageRule = language === 'ar'
        ? 'Write ALL narration in Arabic. Use natural Modern Standard Arabic suitable for spoken narration.'
        : 'Write the narration in English.';

    const strictNote = strict
        ? `\n\nWARNING: Your previous attempt described the footage or used filmmaking
vocabulary. That is a hard failure. Write what a narrator TELLS the audience
about the subject — no camera, no shots, no "we see", in any language.`
        : '';

    return `You are a professional narrator writing the voiceover for a short video.
Think of a nature-documentary narrator or a master storyteller: you speak
directly to the audience about the subject, and the visuals illustrate YOUR
words — not the other way around.

${buildStoryContextBlock(storyContext)}VISUAL BEAT STRUCTURE (what appears on screen per scene — use it ONLY to know
what to talk about when; do NOT describe it):
${sceneDescriptions}

${VOICEOVER_CAMERA_BAN}
8. ${languageRule}

${DELIVERY_MARKER_GUIDE}

${language === 'ar' ? EXAMPLE_AR : EXAMPLE_EN}

SELF-CHECK: Before returning, re-read each script and ask: "Could a listener
who never sees the video still be gripped by this?" If any script describes
imagery or uses a filmmaking word, rewrite that script.${strictNote}

Return one narration script per scene, preserving the scene IDs exactly.`;
}
