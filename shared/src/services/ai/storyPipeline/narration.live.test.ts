/**
 * LIVE narration run — hits the real Gemini API.
 *
 * Gated behind LIVE_AI=1 so normal test runs never spend quota:
 *   VITE_GEMINI_API_KEY=... LIVE_AI=1 npx vitest run --disable-console-intercept src/services/ai/storyPipeline/narration.live.test.ts
 *
 * Reproduces the real production case: user asks for «فيديو عن العنكبوت»
 * (a video about the spider) and expects professional narrator voiceover —
 * hook, facts, punchline — NOT a spoken description of the visuals.
 * Prints the narration per scene plus the cast narrator voice for manual
 * quality rating.
 */

import { describe, it, expect } from 'vitest';
import { generateVoiceoverScripts } from './stages';
import { designNarratorVoice } from './voiceDesign';
import type { ScreenplayScene } from '@/types';

const LIVE = process.env.LIVE_AI === '1';

// A realistic screenplay a spider-documentary breakdown would produce —
// action lines are camera-facing visual text, as in real runs.
const SCENES: ScreenplayScene[] = [
    {
        id: 'scene_1',
        sceneNumber: 1,
        heading: 'خارجي - حديقة مهجورة - فجراً',
        action: 'لقطة واسعة لشبكة عنكبوت ضخمة تتلألأ بقطرات الندى في ضوء الفجر. الكاميرا تقترب ببطء نحو مركز الشبكة حيث يجلس العنكبوت ساكناً تماماً.',
        dialogue: [],
        charactersPresent: [],
    },
    {
        id: 'scene_2',
        sceneNumber: 2,
        heading: 'قريب - جسد العنكبوت',
        action: 'لقطة قريبة جداً تكشف تفاصيل جسد العنكبوت: ثماني أرجل مفصلية، ثماني عيون سوداء لامعة تعكس الضوء. أرجله الأمامية تلمس خيوط الشبكة بخفة كأنها أوتار آلة موسيقية.',
        dialogue: [],
        charactersPresent: [],
    },
    {
        id: 'scene_3',
        sceneNumber: 3,
        heading: 'خارجي - الشبكة - لحظة الصيد',
        action: 'ذبابة تصطدم بالشبكة وتحاول التخلص من الخيوط اللاصقة. اهتزازات تنتقل عبر الخيوط. العنكبوت ينطلق بسرعة خاطفة نحو الفريسة ويلفها بالحرير في ثوانٍ.',
        dialogue: [],
        charactersPresent: [],
    },
    {
        id: 'scene_4',
        sceneNumber: 4,
        heading: 'قريب - الشبكة بعد الصيد - غروب',
        action: 'لقطة أخيرة بطيئة: العنكبوت يعود إلى مركز شبكته في ضوء الغروب البرتقالي، الفريسة ملفوفة بالحرير تتدلى من خيط واحد. الشبكة تهتز بلطف مع النسيم.',
        dialogue: [],
        charactersPresent: [],
    },
];

const STORY_CONTEXT = {
    concept: 'فيديو عن العنكبوت — أخطر صياد في عالم الحشرات',
    genre: 'Documentary',
    tone: 'gripping, factual, awe-inspiring',
};

describe.runIf(LIVE)('LIVE: narrator voiceover quality run', () => {
    it('writes professional narrator VO for «فيديو عن العنكبوت» (real Gemini calls)', async () => {
        const [voiceoverMap, voiceDesign] = await Promise.all([
            generateVoiceoverScripts(SCENES, undefined, 'ar', STORY_CONTEXT),
            designNarratorVoice(STORY_CONTEXT, 'ar'),
        ]);

        // ── Full output for manual rating ──────────────────────────────────
        console.log('\n════════ NARRATOR CASTING (rate this) ════════\n');
        if (voiceDesign) {
            console.log(`  voice:   ${voiceDesign.voiceName}`);
            console.log(`  persona: ${voiceDesign.stylePrompt.persona}`);
            console.log(`  emotion: ${voiceDesign.stylePrompt.emotion}`);
            console.log(`  pacing:  ${voiceDesign.stylePrompt.pacing}`);
        } else {
            console.log('  (voice design failed — would fall back to defaults)');
        }

        console.log('\n════════ NARRATION SCRIPTS (rate this) ════════\n');
        for (const scene of SCENES) {
            console.log(`─── ${scene.heading}`);
            console.log(`  ${voiceoverMap.get(scene.id) ?? '(missing)'}`);
            console.log('');
        }

        expect(voiceoverMap.size).toBeGreaterThan(0);
    }, 180_000);
});

describe.runIf(!LIVE)('LIVE narration (skipped)', () => {
    it.skip('set LIVE_AI=1 to run against the real API', () => {});
});
