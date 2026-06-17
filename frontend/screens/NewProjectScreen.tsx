/**
 * New Project Wizard Screen
 *
 * Step-by-step project creation:
 * 1. Enter project name
 * 2. Choose mode (chat / story / visualizer)
 */

import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Video,
  BookOpen,
  AudioWaveform,
  Music,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  createProject,
  type ProjectType,
} from '@/services/project/projectService';
import { projectWorkspacePath, isProjectType } from '@/router/projectRoutes';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/i18n/useLanguage';
import { uiLogger } from '@/services/infrastructure/logger';
const log = uiLogger.child('NewProject');


// ─── Mode definitions ────────────────────────────────────────────────────────
// Outcome-based names, shared with the Home screen. Each maps 1:1 to a
// ProjectType and routes to its workspace via projectWorkspacePath().

type ModeOption = {
  type: ProjectType;
  labelKey: string;
  descKey: string;
  icon: typeof Video;
  gradient: string;
  accentColor: string;
};

const MODE_OPTIONS: ModeOption[] = [
  {
    type: 'production',
    labelKey: 'newProject.videoTitle',
    descKey: 'newProject.videoDesc',
    icon: Video,
    gradient: 'from-primary/30 via-primary/10 to-transparent',
    accentColor: 'text-primary border-primary/40 hover:border-primary',
  },
  {
    type: 'story',
    labelKey: 'newProject.storyTitle',
    descKey: 'newProject.storyDesc',
    icon: BookOpen,
    gradient: 'from-accent/30 via-accent/10 to-transparent',
    accentColor: 'text-accent border-accent/40 hover:border-accent',
  },
  {
    type: 'visualizer',
    labelKey: 'newProject.visualizerTitle',
    descKey: 'newProject.visualizerDesc',
    icon: AudioWaveform,
    gradient: 'from-ring/30 via-ring/10 to-transparent',
    accentColor: 'text-ring border-ring/40 hover:border-ring',
  },
  {
    type: 'music',
    labelKey: 'newProject.musicTitle',
    descKey: 'newProject.musicDesc',
    icon: Music,
    gradient: 'from-fuchsia-500/30 via-fuchsia-500/10 to-transparent',
    accentColor: 'text-fuchsia-400 border-fuchsia-400/40 hover:border-fuchsia-400',
  },
];

// ─── Animations ──────────────────────────────────────────────────────────────

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.12, delayChildren: 0.1 },
  },
  exit: { opacity: 0, y: -12, transition: { duration: 0.25 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' as const } },
};

// ─── Component ───────────────────────────────────────────────────────────────

export default function NewProjectScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { t, isRTL } = useLanguage();

  // A workflow pre-selected from the Home screen (?type=…). When present we skip
  // the mode-choosing step: name → create → workspace.
  const presetTypeRaw = searchParams.get('type');
  const presetMode = isProjectType(presetTypeRaw)
    ? MODE_OPTIONS.find((m) => m.type === presetTypeRaw) ?? null
    : null;

  const [step, setStep] = useState<1 | 2>(1);
  const [projectName, setProjectName] = useState('');
  const [selectedMode, setSelectedMode] = useState<ModeOption | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  // Guard: redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate('/signin', { state: { from: '/projects/new' } });
    }
  }, [authLoading, isAuthenticated, navigate]);

  // Auto-focus name input when step 1 is shown
  useEffect(() => {
    if (step === 1) {
      setTimeout(() => nameInputRef.current?.focus(), 200);
    }
  }, [step]);

  // ── Handlers ────────────────────────────────────────────────────────────

  const handleModeSelect = async (mode: ModeOption) => {
    setSelectedMode(mode);
    setIsCreating(true);
    setError(null);

    try {
      const project = await createProject({
        title: projectName.trim(),
        type: mode.type,
      });

      if (project) {
        navigate(projectWorkspacePath(project.id, mode.type));
      }
    } catch (err) {
      log.error('[NewProjectScreen] Failed to create project:', err);
      setError(t('newProject.createError') || 'Failed to create project. Please try again.');
      setIsCreating(false);
      setSelectedMode(null);
    }
  };

  const handleNameNext = () => {
    if (!projectName.trim()) return;
    // When the workflow was pre-selected from Home, skip the chooser entirely.
    if (presetMode) {
      void handleModeSelect(presetMode);
      return;
    }
    setStep(2);
  };

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center px-4 relative overflow-hidden" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Ambient glows */}
      <div className="fixed inset-0 pointer-events-none" aria-hidden="true">
        <div
          className="absolute top-[-15%] left-[15%] w-[55%] h-[55%] rounded-full blur-[180px]"
          style={{ backgroundColor: 'oklch(0.70 0.15 190 / 0.07)' }}
        />
        <div
          className="absolute bottom-[-15%] right-[10%] w-[45%] h-[45%] rounded-full blur-[160px]"
          style={{ backgroundColor: 'oklch(0.65 0.25 30 / 0.05)' }}
        />
      </div>

      {/* Back button */}
      <motion.button
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.4 }}
        onClick={() => (step === 2 ? setStep(1) : navigate('/projects'))}
        className={cn(
          'absolute top-6 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors text-sm',
          isRTL ? 'right-6 left-auto flex-row-reverse' : 'left-6'
        )}
        aria-label={step === 2 ? t('newProject.back') : t('nav.projects')}
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        {step === 2 ? t('newProject.back') : t('nav.projects')}
      </motion.button>

      {/* Step indicator */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className={cn(
          "absolute top-7 flex items-center gap-2",
          isRTL ? "right-8 translate-x-0" : "left-1/2 -translate-x-1/2"
        )}
        role="progressbar"
        aria-valuenow={step}
        aria-valuemin={1}
        aria-valuemax={2}
        aria-label={t('newProject.stepIndicator', { current: step, total: 2 })}
      >
        {[1, 2].map((s) => (
          <motion.div
            key={s}
            animate={{
              width: s === step ? 24 : 6,
              backgroundColor: s === step ? 'var(--primary)' : 'var(--border)',
              scale: s === step ? 1.1 : 1,
            }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className="h-1.5 rounded-full"
          />
        ))}
      </motion.div>

      {/* Content */}
      <div className="relative z-10 w-full max-w-lg">
        <AnimatePresence mode="wait">
          {/* ── Step 1: Project Name ── */}
          {step === 1 && (
            <motion.div
              key="step-name"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex flex-col items-center gap-6 text-center"
            >
              <motion.div variants={itemVariants} className="flex flex-col items-center gap-2">
                <h1 className="text-3xl font-display font-bold text-foreground">
                  {t('newProject.nameTitle')}
                </h1>
                <p className="text-muted-foreground text-sm">
                  {t('newProject.nameSubtitle')}
                </p>
              </motion.div>

              <motion.div variants={itemVariants} className="w-full">
                <Input
                  ref={nameInputRef}
                  type="text"
                  placeholder={t('newProject.namePlaceholder')}
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleNameNext()}
                  className="w-full text-center text-lg bg-secondary border-border focus:border-primary/50 h-14 rounded-xl"
                  maxLength={80}
                  aria-label={t('newProject.nameTitle')}
                />
              </motion.div>

              <motion.div variants={itemVariants}>
                <Button
                  onClick={handleNameNext}
                  disabled={!projectName.trim() || isCreating}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground px-8 h-11 gap-2"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      {t('newProject.creating') || 'Creating…'}
                    </>
                  ) : (
                    <>
                      {t('newProject.continue')}
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </motion.div>
            </motion.div>
          )}

          {/* ── Step 2: Choose Mode ── */}
          {step === 2 && (
            <motion.div
              key="step-mode"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex flex-col items-center gap-6 text-center"
            >
              <motion.div variants={itemVariants} className="flex flex-col items-center gap-2">
                <h1 className="text-3xl font-display font-bold text-foreground">
                  {t('newProject.chooseTitle')}
                </h1>
                <p className="text-muted-foreground text-sm">
                  {t('newProject.chooseSubtitle')}
                </p>
              </motion.div>

              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="text-sm text-destructive"
                    role="alert"
                    aria-live="assertive"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <motion.div
                variants={containerVariants}
                className="w-full flex flex-col gap-3"
              >
                {MODE_OPTIONS.map((mode) => {
                  const Icon = mode.icon;
                  const isSelected = selectedMode?.type === mode.type;

                  return (
                    <motion.button
                      key={mode.type}
                      variants={itemVariants}
                      onClick={() => !isCreating && handleModeSelect(mode)}
                      disabled={isCreating}
                      className={cn(
                        'relative w-full text-left rounded-2xl border bg-secondary/50 backdrop-blur-sm p-5',
                        'transition-all duration-200 cursor-pointer overflow-hidden',
                        'flex items-center gap-4',
                        mode.accentColor,
                        isCreating && !isSelected && 'opacity-40 cursor-not-allowed',
                        isRTL && 'flex-row-reverse text-right'
                      )}
                    >
                      {/* Gradient overlay */}
                      <div
                        className={cn(
                          'absolute inset-0 bg-gradient-to-r opacity-0 transition-opacity duration-200 pointer-events-none',
                          mode.gradient,
                          'hover:opacity-100'
                        )}
                      />

                      {/* Icon */}
                      <div
                        className={cn(
                          'relative z-10 w-12 h-12 rounded-xl border flex items-center justify-center flex-shrink-0 bg-background/60',
                          mode.accentColor
                        )}
                      >
                        {isCreating && isSelected ? (
                          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        )}
                      </div>

                      {/* Text */}
                      <div className="relative z-10 min-w-0">
                        <p className="font-semibold text-foreground text-sm leading-tight">
                          {t(mode.labelKey)}
                        </p>
                        <p className="text-muted-foreground text-xs mt-0.5 leading-snug">
                          {t(mode.descKey)}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
