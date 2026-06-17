/**
 * Project → workspace route mapping.
 *
 * Single source of truth for which in-project sub-route each project type opens.
 * Shared by ProjectCard, the New Project wizard, and the Home screen so a given
 * project type always lands in the same workspace from every entry point.
 *
 * Canonical workspace routes:
 *   production → /projects/:id/video       (Video from Topic)
 *   story      → /projects/:id/story       (Story Video)
 *   visualizer → /projects/:id/visualizer  (Lyric Visualizer)
 *   music      → /projects/:id/music        (Music Track)
 */

import type { ProjectType } from '@/services/project/projectService';

export type WorkspaceSubpath = 'video' | 'story' | 'visualizer' | 'music';

export const PROJECT_TYPE_SUBPATH: Record<ProjectType, WorkspaceSubpath> = {
  production: 'video',
  story: 'story',
  visualizer: 'visualizer',
  music: 'music',
};

/** Build the canonical workspace URL for a project. */
export function projectWorkspacePath(projectId: string, type: ProjectType): string {
  return `/projects/${projectId}/${PROJECT_TYPE_SUBPATH[type]}`;
}

/** Narrow an arbitrary string (e.g. a `?type=` query param) to a valid ProjectType. */
export function isProjectType(value: string | null | undefined): value is ProjectType {
  return value === 'production' || value === 'story' || value === 'visualizer' || value === 'music';
}
