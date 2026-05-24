import { useState } from 'react';
import { GenerationPanel } from './panels/GenerationPanel';
import { ExportPanel } from './panels/ExportPanel';
import { StoryPanel } from './panels/StoryPanel';
import { PersistencePanel } from './panels/PersistencePanel';
import { SsePanel } from './panels/SsePanel';
import { JobsPanel } from './panels/JobsPanel';
import { ParallelPanel } from './panels/ParallelPanel';
import { ProductionPanel } from './panels/ProductionPanel';

type TabId = 'story' | 'generation' | 'export' | 'jobs' | 'parallel' | 'production' | 'persistence' | 'sse';

const TABS: Array<{ id: TabId; label: string; subtitle: string }> = [
  { id: 'story', label: 'Story Pipeline', subtitle: 'Phase 5 #1 — orchestrator wired' },
  { id: 'generation', label: 'Generation', subtitle: 'Phase 5 #2 — Zustand replacement' },
  { id: 'export', label: 'Export', subtitle: 'Phase 5 #3 — Zustand replacement' },
  { id: 'jobs', label: 'Job Queue', subtitle: 'Phase 5 #4 — shadow mode' },
  { id: 'parallel', label: 'Parallel Engine', subtitle: 'Phase 5 #5 — shadow mode' },
  { id: 'production', label: 'Production Pipeline', subtitle: 'Phase 5 #6 — supervisor shadow' },
  { id: 'persistence', label: 'Persistence Actor', subtitle: 'Phase 3.3 — debounced writes' },
  { id: 'sse', label: 'SSE Actor', subtitle: 'Phase 3.2 — connection lifecycle' },
];

export function App() {
  const [tab, setTab] = useState<TabId>('story');

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>XState Inspector</h1>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <div>{t.label}</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{t.subtitle}</div>
          </button>
        ))}
      </aside>
      <main className="main">
        {tab === 'story' && <StoryPanel />}
        {tab === 'generation' && <GenerationPanel />}
        {tab === 'export' && <ExportPanel />}
        {tab === 'jobs' && <JobsPanel />}
        {tab === 'parallel' && <ParallelPanel />}
        {tab === 'production' && <ProductionPanel />}
        {tab === 'persistence' && <PersistencePanel />}
        {tab === 'sse' && <SsePanel />}
      </main>
    </div>
  );
}
