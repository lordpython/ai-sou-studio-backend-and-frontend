/**
 * LIVE shot-breakdown run — hits the real Gemini API.
 *
 * Gated behind LIVE_AI=1 so normal test runs never spend quota:
 *   VITE_GEMINI_API_KEY=... LIVE_AI=1 npx vitest run src/services/ai/shotBreakdownAgent.live.test.ts
 *
 * Prints the full model output (shots + script segments) for manual quality
 * rating. Scene mirrors the real production case: an artistic, quiet Arabic
 * spider story.
 */

import { describe, it, expect } from 'vitest';
import { breakSceneIntoShots } from './shotBreakdownAgent';
import type { ScreenplayScene } from '@/types';
import type { CharacterInput } from '../prompt/imageStyleGuide';

const LIVE = process.env.LIVE_AI === '1';

const SCENE: ScreenplayScene = {
    id: 'scene_2',
    sceneNumber: 2,
    heading: 'داخلي - زاوية غرفة قديمة مهجورة - ليل',
    action:
        'في ضوء القمر المتسلل من نافذة مكسورة، تنسج العنكبوت "سُدى" خيوطها الفضية ببطء وإتقان. ' +
        'كل خيط يلتقط شعاعاً من الضوء فيتحول إلى وتر من نور. قطرات الندى تتجمع على الشبكة نصف المكتملة. ' +
        'في الأسفل، يظهر ظل يد بشرية تقترب من مقبض المكنسة المسندة إلى الجدار. تتوقف سُدى عن النسج، ' +
        'خيوطها ترتجف مع اهتزاز خطوات تقترب. اليد تتردد، ثم تنسحب ببطء إلى الظلام، تاركة الشبكة سليمة.',
    dialogue: [],
    charactersPresent: ['سُدى'],
};

const CHARACTERS: CharacterInput[] = [
    {
        name: 'سُدى',
        visualDescription:
            'عنكبوت صغيرة رمادية اللون بلمعة فضية على ظهرها، أرجل رفيعة رشيقة، عيون سوداء صغيرة تعكس ضوء القمر',
        facialTags: 'silver-grey orb weaver spider, delicate slender legs, moonlight glinting on carapace',
    },
];

describe.runIf(LIVE)('LIVE: shot breakdown quality run', () => {
    it('breaks the spider scene into shots (real Gemini call)', async () => {
        const shots = await breakSceneIntoShots(
            SCENE,
            'Artistic Drama — quiet, poetic, contemplative',
            undefined,
            undefined,
            'fragile beauty under silent threat', // emotionalContext / mood
            CHARACTERS,
            24, // per-scene duration share in seconds → ~4-8 shots
        );

        // ── Full raw output for manual rating ──────────────────────────────
        console.log('\n════════ SHOT BREAKDOWN OUTPUT (rate this) ════════\n');
        for (const shot of shots) {
            console.log(`─── Shot ${shot.shotNumber} ─ ${shot.shotType} / ${shot.cameraAngle} / ${shot.movement} / ${shot.duration}s`);
            console.log(`  emotion:       ${shot.emotion}`);
            console.log(`  lighting:      ${shot.lighting}`);
            console.log(`  description:   ${shot.description}`);
            console.log(`  scriptSegment: ${shot.scriptSegment ?? '(none)'}`);
            console.log('');
        }
        console.log('════════ RAW JSON ════════');
        console.log(JSON.stringify(shots, null, 2));

        expect(shots.length).toBeGreaterThan(0);
    }, 120_000);
});

describe.runIf(!LIVE)('LIVE shot breakdown (skipped)', () => {
    it.skip('set LIVE_AI=1 to run against the real API', () => {});
});
