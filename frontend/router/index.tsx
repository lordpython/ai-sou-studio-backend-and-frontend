/**
 * Router configuration — canonical nested routes per project.
 *
 * Canonical project URLs:
 *   /projects/:id/story
 *   /projects/:id/video
 *   /projects/:id/music
 *   /projects/:id/preview
 *   /projects/:id/settings
 *
 * Legacy paths (/story/:id, /preview/:id, /projects/:id, /visualizer,
 * /studio?projectId=…&mode=…) remain as redirects so existing links don't break.
 */

import { Suspense, lazy } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { RouteLayout } from './RouteLayout';
import { useProjectSession } from '../hooks/useProjectSession';

const HomeScreen = lazy(() => import('../screens/HomeScreen'));
const StudioScreen = lazy(() => import('../screens/StudioScreen'));
const VisualizerScreen = lazy(() => import('../screens/VisualizerScreen'));
const MusicScreen = lazy(() => import('../screens/MusicScreen'));
const ProjectsScreen = lazy(() => import('../screens/ProjectsScreen'));
const NewProjectScreen = lazy(() => import('../screens/NewProjectScreen'));
const PreviewScreen = lazy(() => import('../screens/PreviewScreen'));
const ProjectSettingsScreen = lazy(() => import('../screens/ProjectSettingsScreen'));
const TemplatesScreen = lazy(() => import('../screens/TemplatesScreen'));
const AccountScreen = lazy(() => import('../screens/AccountScreen'));
const ExportsScreen = lazy(() => import('../screens/ExportsScreen'));
const AnalyticsScreen = lazy(() => import('../screens/AnalyticsScreen'));
const SignInScreen = lazy(() => import('../screens/SignInScreen'));
const HelpScreen = lazy(() => import('../screens/HelpScreen'));
const NotFoundScreen = lazy(() => import('../screens/NotFoundScreen'));

/** Default a bare /projects/:id to the story workspace. */
function ProjectDefaultRedirect() {
  const { projectId } = useParams<{ projectId: string }>();
  return <Navigate to={`/projects/${projectId}/story`} replace />;
}

/**
 * /projects/:id/music resolver.
 *
 * Visualizer projects historically lived at /music. Now /music is the Music
 * Track workspace, so for a visualizer-type project we redirect to the
 * canonical /visualizer route; everything else renders the Music workspace.
 */
function MusicRouteResolver() {
  const { projectId } = useParams<{ projectId: string }>();
  const { project, isLoading } = useProjectSession(projectId);

  if (isLoading) return <LoadingFallback />;
  if (project?.type === 'visualizer') {
    return <Navigate to={`/projects/${projectId}/visualizer`} replace />;
  }
  return <MusicScreen />;
}

/** Legacy /story/:id → /projects/:id/story */
function LegacyStoryRedirect() {
  const { projectId } = useParams<{ projectId: string }>();
  return <Navigate to={`/projects/${projectId}/story`} replace />;
}

/** Legacy /preview/:id → /projects/:id/preview */
function LegacyPreviewRedirect() {
  const { projectId } = useParams<{ projectId: string }>();
  return <Navigate to={`/projects/${projectId}/preview`} replace />;
}

/**
 * Legacy /studio?projectId=…&mode=… → canonical destination.
 *
 * With a projectId: redirect to that project's workspace subpath.
 * Without a projectId: send the user through the New Project wizard with the
 * workflow pre-selected (every creation now starts from a project).
 */
function LegacyStudioRedirect() {
  const [params] = useSearchParams();
  const projectId = params.get('projectId');
  const modeRaw = params.get('mode');

  if (projectId) {
    // Legacy mode → canonical workspace subpath. 'video' is the production workflow.
    const subpath = modeRaw === 'video' ? 'video' : modeRaw === 'music' ? 'music' : 'story';
    return <Navigate to={`/projects/${projectId}/${subpath}`} replace />;
  }

  // No project yet → New Project wizard. Pre-select the workflow only when a
  // mode was explicitly given; otherwise show the chooser.
  const type = modeRaw === 'video' ? 'production' : modeRaw === 'music' ? 'music' : modeRaw === 'story' ? 'story' : null;
  return <Navigate to={type ? `/projects/new?type=${type}` : '/projects/new'} replace />;
}

/** Legacy /visualizer (no project) → New Project wizard, visualizer pre-selected. */
function LegacyVisualizerRedirect() {
  const [params] = useSearchParams();
  const projectId = params.get('projectId');
  if (projectId) {
    return <Navigate to={`/projects/${projectId}/visualizer`} replace />;
  }
  return <Navigate to="/projects/new?type=visualizer" replace />;
}

function LoadingFallback() {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          <Route element={<RouteLayout />}>
            <Route path="/" element={<HomeScreen />} />

            <Route path="/projects" element={<ProjectsScreen />} />
            <Route path="/projects/new" element={<NewProjectScreen />} />

            {/* Canonical nested project routes */}
            <Route path="/projects/:projectId" element={<ProjectDefaultRedirect />} />
            <Route path="/projects/:projectId/story" element={<StudioScreen />} />
            <Route path="/projects/:projectId/video" element={<StudioScreen />} />
            <Route path="/projects/:projectId/visualizer" element={<VisualizerScreen />} />
            <Route path="/projects/:projectId/music" element={<MusicRouteResolver />} />
            <Route path="/projects/:projectId/preview" element={<PreviewScreen />} />
            <Route path="/projects/:projectId/settings" element={<ProjectSettingsScreen />} />

            {/* Legacy redirects — kept for bookmarks, external links, and in-app history */}
            <Route path="/story/:projectId" element={<LegacyStoryRedirect />} />
            <Route path="/preview/:projectId" element={<LegacyPreviewRedirect />} />
            <Route path="/studio" element={<LegacyStudioRedirect />} />
            <Route path="/visualizer" element={<LegacyVisualizerRedirect />} />

            <Route path="/templates" element={<TemplatesScreen />} />
            <Route path="/account" element={<AccountScreen />} />
            <Route path="/exports" element={<ExportsScreen />} />
            <Route path="/analytics" element={<AnalyticsScreen />} />
            <Route path="/help" element={<HelpScreen />} />
            <Route path="/signin" element={<SignInScreen />} />

            <Route path="*" element={<NotFoundScreen />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export { routes, getRouteByPath, isValidRoute } from './routes';
export { UnsavedChangesGuard, useUnsavedChanges } from './guards';
