/**
 * TimelineEditorPanel — the "Timeline Editor" sub-view of the Studio.
 *
 * Wraps the full-featured VideoEditor (multi-track timeline incl. music
 * tracks). Hosted as a studioMode within StudioScreen; reached from the
 * "Timeline Editor" header toggle or "open in editor" from video/story.
 *
 * (Previously named MusicPanel, which was misleading — it edits video, not
 * music.)
 */

import React from 'react';
import { VideoEditor } from '@/components/VideoEditor';

export interface TimelineEditorPanelProps {
  className?: string;
}

export function TimelineEditorPanel({ className }: TimelineEditorPanelProps) {
  return <VideoEditor className={className} />;
}
