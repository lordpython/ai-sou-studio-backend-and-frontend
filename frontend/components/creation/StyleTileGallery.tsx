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
