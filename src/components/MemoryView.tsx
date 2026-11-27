import { useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Download,
  Edit3,
  ExternalLink,
  PauseCircle,
  Pin,
  PlayCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { DailyPick, MemoryCategory, MemoryItem } from '../types/stonic';

interface MemoryViewProps {
  appName: string;
  memories: MemoryItem[];
  memoryPaused: boolean;
  dailyPicks: DailyPick[];
  loadingPicks: boolean;
  dailyBriefing: string;
  loadingBriefing: boolean;
  onTogglePause: () => void;
  onAddMemory: (category: MemoryCategory, content: string) => void;
  onEditMemory: (id: string, content: string) => void;
  onTogglePin: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
  onImportMemories: (items: MemoryItem[]) => void;
  onRefreshPicks: () => void;
  onGenerateBriefing: () => void;
  onSpeakBriefing: (text: string) => void;
}

export function MemoryView({
  appName,
  memories,
  memoryPaused,
  dailyPicks,
  loadingPicks,
  dailyBriefing,
  loadingBriefing,
  onTogglePause,
  onAddMemory,
  onEditMemory,
  onTogglePin,
  onDeleteMemory,
  onClearMemories,
  onImportMemories,
  onRefreshPicks,
  onGenerateBriefing,
  onSpeakBriefing,
}: MemoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'pinned' | MemoryCategory>('all');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [importFeedback, setImportFeedback] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered =
    filter === 'all'
      ? memories
      : filter === 'pinned'
        ? memories.filter((m) => m.pinned)
        : memories.filter((m) => m.category === filter);

  // Always show pinned memories first
  const visibleMemories = [...filtered].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const handleAdd = () => {
    if (!newContent.trim()) return;
    onAddMemory(newCategory, newContent.trim());
    setNewContent('');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-memories-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        setImportFeedback('Invalid JSON format: expected an array of memories.');
        return;
      }
      const validCats: MemoryCategory[] = ['profile', 'preference', 'routine', 'project', 'note'];
      const now = new Date().toISOString();
      const sanitized: MemoryItem[] = parsed
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id ? item.id : `imp-${Date.now()}-${idx}`,
          category: validCats.includes(item.category as MemoryCategory)
            ? (item.category as MemoryCategory)
            : 'note',
          content: String(item.content || '').trim(),
          pinned: Boolean(item.pinned),
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : now,
          updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : now,
        }))
        .filter((item) => item.content.length > 0);
      onImportMemories(sanitized);
      setImportFeedback(`Imported ${sanitized.length} memories.`);
      setTimeout(() => setImportFeedback(''), 2500);
    } catch {
      setImportFeedback('Could not parse JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Local Memory Circuit */}
      <section className="lg:col-span-7 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-100">
              Local Memory Circuit
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Pin important facts, export/import JSON backups, or edit what {appName} remembers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              title="Export Memories as JSON"
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Import Memories from JSON"
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Import</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={onTogglePause}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                memoryPaused
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  : 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/[0.08]'
              }`}
            >
              {memoryPaused ? (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>Resume</span>
                </>
              ) : (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              )}
            </button>
            {memories.length > 0 && (
              <button
                type="button"
                onClick={onClearMemories}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {importFeedback && (
          <div className="px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-200">
            {importFeedback}
          </div>
        )}

        {/* Category Filter */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white/[0.03] rounded-lg w-fit">
          {(['all', 'pinned', 'profile', 'preference', 'routine', 'project', 'note'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  filter === cat ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>

        {/* Add Memory */}
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-sky-400/50"
          >
            <option value="profile">Profile</option>
            <option value="preference">Preference</option>
            <option value="routine">Routine</option>
            <option value="project">Project</option>
            <option value="note">Note</option>
          </select>
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
            }}
            placeholder={`Add a detail for ${appName} to remember...`}
            className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* Memory Rows */}
        <div className="divide-y divide-white/[0.06]">
          {visibleMemories.map((item) => (
            <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="capitalize text-sky-400 font-medium">{item.category}</span>
                  {item.pinned && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                      PINNED
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{new Date(item.updatedAt).toLocaleDateString()}</span>
                </div>

                {editingId === item.id ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="flex-1 bg-[#06090F] border border-sky-400/40 rounded-lg px-2.5 py-1.5 text-sm text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editDraft.trim()) onEditMemory(item.id, editDraft.trim());
                        setEditingId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-medium flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-slate-200 leading-relaxed">{item.content}</p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0 pt-1">
                <button
                  type="button"
                  onClick={() => onTogglePin(item.id)}
                  aria-label={item.pinned ? 'Unpin memory' : 'Pin memory'}
                  title={item.pinned ? 'Unpin memory' : 'Pin memory'}
                  className={`p-1.5 rounded-lg hover:bg-white/5 ${
                    item.pinned ? 'text-amber-300' : 'text-slate-400 hover:text-amber-200'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id);
                    setEditDraft(item.content);
                  }}
                  aria-label="Edit memory"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(item.id)}
                  aria-label="Delete memory"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {visibleMemories.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              No saved memories in this view yet. Talk with {appName} or add one above.
            </div>
          )}
        </div>
      </section>

      {/* Right: Daily AI Briefing + Personalized Daily Web Picks */}
      <div className="lg:col-span-5 space-y-6 h-fit">
        {/* Daily AI Briefing Card */}
        <section className="bg-[#0D131F] border border-cyan-500/20 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <h2 className="text-base font-display font-semibold text-slate-100">
                Daily AI Briefing
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              {dailyBriefing && (
                <button
                  type="button"
                  onClick={() => onSpeakBriefing(dailyBriefing)}
                  title="Speak Daily Briefing"
                  className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-cyan-500/15 text-cyan-300"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={loadingBriefing}
                onClick={onGenerateBriefing}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3 h-3 ${loadingBriefing ? 'animate-spin' : ''}`} />
                <span>{loadingBriefing ? 'Preparing...' : 'Generate'}</span>
              </button>
            </div>
          </div>

          {dailyBriefing ? (
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
              {dailyBriefing}
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              Generate a personalized daily executive summary combining your pinned memories, open tasks, world headlines, and system status.
            </p>
          )}
        </section>

        {/* Daily Web Picks */}
        <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div>
              <h2 className="text-lg font-display font-semibold text-slate-100">
                Daily Web Picks
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Curated live using your memory profile and Google Search.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingPicks}
              onClick={onRefreshPicks}
              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 text-xs font-medium text-slate-100 flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPicks ? 'animate-spin' : ''}`} />
              <span>{loadingPicks ? 'Curating...' : 'Refresh'}</span>
            </button>
          </div>

          <div className="space-y-3">
            {dailyPicks.map((pick) => (
              <article
                key={pick.id}
                className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:border-white/15 transition-colors"
              >
                <div className="text-xs text-sky-400 font-medium">{pick.topic}</div>
                <h3 className="mt-1 text-sm font-display font-semibold text-slate-100">
                  {pick.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{pick.summary}</p>
                {pick.url && (
                  <a
                    href={pick.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2.5 inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                  >
                    <span>Read source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </article>
            ))}

            {dailyPicks.length === 0 && !loadingPicks && (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-slate-400">
                  Generate fresh reading picks tailored to what {appName} knows about you.
                </p>
                <button
                  type="button"
                  onClick={onRefreshPicks}
                  className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
                >
                  Generate Today&apos;s Web Picks
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
