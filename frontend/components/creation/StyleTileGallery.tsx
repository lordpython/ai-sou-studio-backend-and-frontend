/**
 * StyleTileGallery — compact visual-style tile grid used at creation entry
 * (FormatSelector, IdeaView) so users lock a style BEFORE agents run.
 * Full-page StyleSelector (breakdown step) remains for later adjustments.
 *
 * Visual reference: Gemini "Create videos" template gallery — borderless
 * full-bleed tiles, large corner radius, white label bottom-left on a scrim.
 */
import React from 'react';
import { Check } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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

/** Single spring used for every interaction in the gallery — keep motion consistent. */
const SPRING = { type: 'spring', stiffness: 400, damping: 30 } as const;

const gridVariants = {
    hidden: {},
    visible: { transition: { staggerChildren: 0.03 } },
};

const tileVariants = {
    hidden: { opacity: 0, y: 8 },
    visible: { opacity: 1, y: 0, transition: SPRING },
};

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
    const reduceMotion = useReducedMotion();
    const interactive = !disabled && !reduceMotion;

    return (
        <div>
            <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-[11px] font-medium tracking-[0.15em] uppercase text-zinc-500">
                    {label}
                </span>
            </div>
            <motion.div
                className="grid grid-cols-2 sm:grid-cols-3 gap-3"
                variants={reduceMotion ? undefined : gridVariants}
                initial="hidden"
                animate="visible"
            >
                {styles.map((style) => {
                    const isSelected = selectedStyle === style.id;
                    return (
                        <motion.button
                            key={style.id}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={style.name}
                            data-style-id={style.id}
                            variants={reduceMotion ? undefined : tileVariants}
                            whileHover={interactive ? { scale: 1.02 } : undefined}
                            whileTap={interactive ? { scale: 0.98 } : undefined}
                            transition={SPRING}
                            onClick={() => !disabled && onSelectStyle(style.id)}
                            disabled={disabled}
                            className={`
                                group relative overflow-hidden rounded-2xl text-left
                                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400
                                disabled:opacity-40 disabled:cursor-not-allowed
                                ${isSelected ? 'ring-2 ring-blue-500' : 'ring-0'}
                            `}
                        >
                            <div className={`aspect-video relative ${getStyleGradient(style.id)}`}>
                                {style.sampleImage && (
                                    <img
                                        src={style.sampleImage}
                                        alt=""
                                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transform-none"
                                        onError={(e) => {
                                            (e.target as HTMLImageElement).style.display = 'none';
                                        }}
                                    />
                                )}
                                <div className="absolute inset-x-0 bottom-0 px-3 pb-2 pt-6 bg-gradient-to-t from-black/60 via-black/25 to-transparent">
                                    <span className="text-[13px] font-normal text-white leading-tight drop-shadow-sm">
                                        {style.name}
                                    </span>
                                </div>
                                <AnimatePresence>
                                    {isSelected && (
                                        <motion.div
                                            initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
                                            animate={{ scale: 1, opacity: 1 }}
                                            exit={reduceMotion ? undefined : { scale: 0.5, opacity: 0 }}
                                            transition={SPRING}
                                            className="absolute top-2 right-2 w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center shadow-md"
                                        >
                                            <Check className="w-3 h-3 text-white" />
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </motion.button>
                    );
                })}
            </motion.div>
        </div>
    );
}

export default StyleTileGallery;
