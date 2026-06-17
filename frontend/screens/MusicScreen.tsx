/**
 * Music Screen — "Music Track" workspace.
 *
 * Project-backed home for AI music generation. Hosts the existing
 * MusicGeneratorModal (unchanged) and lists generated tracks. This gives the
 * "Music Track" workflow a real, routed destination instead of the old broken
 * path that dropped users into the video chat panel.
 *
 * Canonical route: /projects/:projectId/music
 */

import React, { useState, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Music, Sparkles, Play, Pause } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import MusicGeneratorModal from '@/components/music/MusicGeneratorModal';
import { useLanguage } from '@/i18n/useLanguage';
import { useProjectSession } from '@/hooks/useProjectSession';
import { useSunoMusic } from '@/hooks/useSunoMusic';
import type { SunoGeneratedTrack } from '@/services/music/sunoService';

export default function MusicScreen() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const routeParams = useParams<{ projectId?: string }>();
  const [searchParams] = useSearchParams();

  // Canonical: /projects/:projectId/music — legacy fallback: ?projectId=
  const projectId = routeParams.projectId ?? searchParams.get('projectId') ?? undefined;

  const { project } = useProjectSession(projectId);

  const {
    musicState,
    generateMusic,
    generateLyrics,
    selectTrack,
    refreshCredits,
    getSelectedTrack,
    uploadAudio,
    uploadAndCover,
    addVocals,
    addInstrumental,
  } = useSunoMusic();

  // Open the generator on entry so the workspace is immediately actionable.
  const [showGenerator, setShowGenerator] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const tracks = musicState.generatedTracks;

  const handlePlayToggle = useCallback((track: SunoGeneratedTrack) => {
    selectTrack(track.id);
    if (playingId === track.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = track.audio_url;
    audioRef.current.onended = () => setPlayingId(null);
    void audioRef.current.play();
    setPlayingId(track.id);
  }, [playingId, selectTrack]);

  // Stop playback when the screen unmounts.
  React.useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const headerActions = tracks.length > 0 ? (
    <Button
      onClick={() => setShowGenerator(true)}
      size="sm"
      className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
    >
      <Sparkles className="w-4 h-4" />
      {t('music.generateAnother')}
    </Button>
  ) : null;

  return (
    <ScreenLayout
      title={project?.title || t('music.title')}
      showBackButton
      onBack={() => navigate('/projects')}
      headerActions={headerActions}
      maxWidth="2xl"
      contentClassName="py-8"
    >
      {tracks.length === 0 ? (
        // Empty state — prompt the user to generate their first track.
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="flex flex-col items-center justify-center text-center gap-5 min-h-[50vh]"
        >
          <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center">
            <Music className="w-7 h-7 text-primary" aria-hidden="true" />
          </div>
          <div className="max-w-md">
            <h2 className="text-2xl font-display font-bold text-foreground mb-2">
              {t('music.emptyTitle')}
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t('music.emptySubtitle')}
            </p>
          </div>
          <Button
            onClick={() => setShowGenerator(true)}
            className="bg-primary hover:bg-primary/90 text-primary-foreground gap-2 h-11 px-6"
          >
            <Sparkles className="w-4 h-4" />
            {t('music.generateCta')}
          </Button>
        </motion.div>
      ) : (
        // Generated tracks list.
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-foreground mb-1">{t('music.tracksTitle')}</h2>
          {tracks.map((track) => {
            const isSelected = getSelectedTrack()?.id === track.id;
            const isPlaying = playingId === track.id;
            return (
              <div
                key={track.id}
                className={`flex items-center gap-4 rounded-xl border p-4 transition-colors ${
                  isSelected ? 'border-primary/50 bg-primary/5' : 'border-border bg-secondary/40'
                }`}
              >
                <button
                  onClick={() => handlePlayToggle(track)}
                  className="w-11 h-11 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center flex-shrink-0 hover:bg-primary/25 transition-colors"
                  aria-label={isPlaying ? t('music.pause') : t('music.play')}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 text-primary" />
                  ) : (
                    <Play className="w-5 h-5 text-primary" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground text-sm truncate">{track.title}</p>
                  {track.style && (
                    <p className="text-muted-foreground text-xs mt-0.5 truncate">{track.style}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MusicGeneratorModal
        open={showGenerator}
        onClose={() => setShowGenerator(false)}
        initialTopic={project?.topic || ''}
        musicState={musicState}
        onGenerateMusic={generateMusic}
        onGenerateLyrics={generateLyrics}
        onSelectTrack={selectTrack}
        onAddToTimeline={() => setShowGenerator(false)}
        onRefreshCredits={refreshCredits}
        onUploadAudio={uploadAudio}
        onUploadAndCover={uploadAndCover}
        onAddVocals={addVocals}
        onAddInstrumental={addInstrumental}
        initialMode="generate"
      />
    </ScreenLayout>
  );
}
