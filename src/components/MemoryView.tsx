import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Download,
  Edit3,
  ExternalLink,
  Heart,
  PauseCircle,
  Pin,
  PlayCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  DailyPick,
  EmotionalMemoryItem,
  EmotionalMemoryKind,
  HumanEmotionId,
  MemoryCategory,
  MemoryItem,
} from '../types/stonic';
import { buildMemoryInsights, CATEGORY_STYLE, type MemoryTopicItem } from '../utils/memoryInsights';

interface MemoryViewProps {
  appName: string;
  memories: MemoryItem[];
  memoryPaused: boolean;
  emotionalMemories?: EmotionalMemoryItem[];
  emotionalMemoryEnabled?: boolean;
  onToggleEmotionalMemory?: () => void;
  onAddEmotionalMemory?: (
    kind: EmotionalMemoryKind,
    content: string,
    emotionTag?: HumanEmotionId
  ) => void;
  onEditEmotionalMemory?: (id: string, content: string) => void;
  onDeleteEmotionalMemory?: (id: string) => void;
  onClearSessionEmotionalContext?: () => void;
  onClearAllEmotionalMemories?: () => void;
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
  emotionalMemories = [],
  emotionalMemoryEnabled = true,
  onToggleEmotionalMemory,
  onAddEmotionalMemory,
  onEditEmotionalMemory,
  onDeleteEmotionalMemory,
  onClearSessionEmotionalContext,
  onClearAllEmotionalMemories,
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
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [hoveredTopic, setHoveredTopic] = useState<MemoryTopicItem | null>(null);
  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [importFeedback, setImportFeedback] = useState('');
  const [emoKind, setEmoKind] = useState<EmotionalMemoryKind>('happy_topic');
  const [emoTag, setEmoTag] = useState<HumanEmotionId>('affection');
  const [emoContent, setEmoContent] = useState('');
  const [emoEditingId, setEmoEditingId] = useState<string | null>(null);
  const [emoEditDraft, setEmoEditDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);

  const insights = useMemo(() => buildMemoryInsights(memories), [memories]);

  const activeTopicItem = useMemo(
    () =>
      selectedTopic
        ? insights.topics.find((t) => t.normalized === selectedTopic) ?? null
        : null,
    [insights.topics, selectedTopic]
  );

  const filtered = useMemo(() => {
    const base =
      filter === 'all'
        ? memories
        : filter === 'pinned'
          ? memories.filter((m) => m.pinned)
          : memories.filter((m) => m.category === filter);

    if (!selectedTopic) return base;
    const topicIds = activeTopicItem ? new Set(activeTopicItem.memoryIds) : null;
    if (topicIds) {
      return base.filter((m) => topicIds.has(m.id));
    }
    return base.filter((m) => m.content.toLowerCase().includes(selectedTopic));
  }, [memories, filter, selectedTopic, activeTopicItem]);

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

  const inspectedTopic = hoveredTopic ?? activeTopicItem ?? insights.topTopic;

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Top: Memory Insights Word Cloud */}
      <section className="lg:col-span-12 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-100">
              Memory Insights
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              Most discussed topics in {appName}&apos;s persistent memory
              <span aria-hidden="true"> · </span>
              <span>{insights.totalMemories} memories</span>
              <span aria-hidden="true"> · </span>
              <span>{insights.uniqueTopicCount} topics</span>
              <span aria-hidden="true"> · </span>
              <span>{insights.pinnedCount} pinned</span>
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {inspectedTopic && (
              <div className="text-slate-300 tabular-nums whitespace-nowrap">
                <span className="text-slate-500">{hoveredTopic ? 'Preview:' : activeTopicItem ? 'Filtered:' : 'Top topic:'}</span>{' '}
                <span className={`font-semibold ${CATEGORY_STYLE[inspectedTopic.dominantCategory].textClass}`}>
                  {inspectedTopic.word}
                </span>
                <span aria-hidden="true" className="text-slate-600"> · </span>
                <span className="font-mono text-slate-400">
                  {inspectedTopic.count}× in {inspectedTopic.memoryCount} {inspectedTopic.memoryCount === 1 ? 'memory' : 'memories'}
                </span>
              </div>
            )}
            {selectedTopic && (
              <button
                type="button"
                onClick={() => setSelectedTopic(null)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <X className="w-3 h-3" />
                <span>Clear Topic</span>
              </button>
            )}
          </div>
        </div>

        {insights.topics.length === 0 ? (
          <div className="rounded-xl bg-[#06090F] border border-white/[0.06] py-10 px-4 text-center space-y-2.5">
            <p className="text-sm text-slate-300">No recurring memory topics yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              As you talk with {appName} or save facts below, frequent themes and keywords will form an interactive topic cloud here.
            </p>
            <button
              type="button"
              onClick={() => addInputRef.current?.focus()}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
            >
              Add First Memory
            </button>
          </div>
        ) : (
          <>
            <div
              role="region"
              aria-label="Memory topics word cloud"
              className="relative rounded-xl bg-[#06090F] border border-white/[0.06] px-6 py-6 min-h-[164px] flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5 overflow-hidden"
            >
              {insights.topics.map((topic) => {
                const isSelected = selectedTopic === topic.normalized;
                const catStyle = CATEGORY_STYLE[topic.dominantCategory];
                const weightClass =
                  topic.weightRatio >= 0.65
                    ? 'font-bold'
                    : topic.weightRatio >= 0.3
                      ? 'font-semibold'
                      : 'font-medium';
                return (
                  <button
                    key={topic.normalized}
                    type="button"
                    onClick={() =>
                      setSelectedTopic((prev) =>
                        prev === topic.normalized ? null : topic.normalized
                      )
                    }
                    onMouseEnter={() => setHoveredTopic(topic)}
                    onMouseLeave={() => setHoveredTopic(null)}
                    onFocus={() => setHoveredTopic(topic)}
                    onBlur={() => setHoveredTopic(null)}
                    title={`${topic.word}: mentioned ${topic.count} times (${catStyle.label}) — click to filter`}
                    style={{
                      fontSize: `${topic.fontSizePx}px`,
                      lineHeight: 1.2,
                      transform: `translateY(${topic.offsetY}px)`,
                    }}
                    className={`px-2 py-0.5 rounded-lg transition-all duration-150 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${weightClass} ${
                      isSelected
                        ? 'bg-cyan-500/20 text-white ring-1 ring-cyan-400/50 scale-105'
                        : `${catStyle.chipClass} opacity-90 hover:opacity-100 hover:scale-105`
                    }`}
                  >
                    {topic.word}
                  </button>
                );
              })}
            </div>

            {/* Category Distribution Strip */}
            <div className="space-y-2 pt-1">
              <div className="h-1.5 w-full rounded-full bg-white/[0.05] overflow-hidden flex">
                {(['profile', 'preference', 'routine', 'project', 'note'] as MemoryCategory[]).map(
                  (cat) => {
                    const count = insights.categoryCounts[cat] || 0;
                    const pct = insights.totalMemories > 0 ? (count / insights.totalMemories) * 100 : 0;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={cat}
                        style={{ width: `${pct}%`, backgroundColor: CATEGORY_STYLE[cat].barColor }}
                        title={`${CATEGORY_STYLE[cat].label}: ${count}`}
                        className="h-full transition-all duration-300"
                      />
                    );
                  }
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  {(['profile', 'preference', 'routine', 'project', 'note'] as MemoryCategory[]).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFilter((prev) => (prev === cat ? 'all' : cat))}
                        className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          filter === cat ? 'text-white font-semibold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: CATEGORY_STYLE[cat].barColor }}
                        />
                        <span>{CATEGORY_STYLE[cat].label}</span>
                        <span className="font-mono text-slate-500">{insights.categoryCounts[cat]}</span>
                      </button>
                    )
                  )}
                </div>
                <span className="text-[11px] text-slate-500">
                  Click any word to filter memories below
                </span>
              </div>
            </div>
          </>
        )}
      </section>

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
            ref={addInputRef}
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

        {selectedTopic && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-xs">
            <span className="text-slate-300 tabular-nums">
              Showing memories for topic{' '}
              <span className="font-semibold text-cyan-200">
                {activeTopicItem?.word || selectedTopic}
              </span>
              <span aria-hidden="true" className="text-slate-500"> · </span>
              <span className="font-mono text-slate-400">{visibleMemories.length} matches</span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedTopic(null)}
              className="text-cyan-300 hover:text-white font-medium whitespace-nowrap"
            >
              Reset
            </button>
          </div>
        )}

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

      {/* Bottom: Consent-Controlled Emotional Memory */}
      <section className="lg:col-span-12 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Heart className="w-4 h-4 text-rose-400" />
            <div>
              <h2 className="text-lg font-display font-semibold text-slate-100">
                Emotional Memory (Consent-Controlled)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                View, edit, or delete what Maya remembers about your feelings, comforting preferences, and meaningful moments.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleEmotionalMemory && (
              <button
                type="button"
                onClick={onToggleEmotionalMemory}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                  emotionalMemoryEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                }`}
              >
                {emotionalMemoryEnabled ? (
                  <>
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Enabled</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Paused</span>
                  </>
                )}
              </button>
            )}
            {onClearSessionEmotionalContext && (
              <button
                type="button"
                onClick={onClearSessionEmotionalContext}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 transition-colors"
              >
                Clear Session Mood Context
              </button>
            )}
            {onClearAllEmotionalMemories && emotionalMemories.length > 0 && (
              <button
                type="button"
                onClick={onClearAllEmotionalMemories}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {onAddEmotionalMemory && (
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Emotional Memory Category"
              value={emoKind}
              onChange={(e) => setEmoKind(e.target.value as EmotionalMemoryKind)}
              className="bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-400/50"
            >
              <option value="happy_topic">Makes You Happy</option>
              <option value="sensitive_topic">Sensitive / Upsetting Topic</option>
              <option value="affection_pref">Affection Preference</option>
              <option value="comm_style">Communication Style</option>
              <option value="roleplay_context">Shared Jokes &amp; Moments</option>
              <option value="conversation_moment">Conversation Moment</option>
            </select>
            <select
              aria-label="Emotion Tag"
              value={emoTag}
              onChange={(e) => setEmoTag(e.target.value as HumanEmotionId)}
              className="bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-400/50"
            >
              <option value="affection">Affection</option>
              <option value="happiness">Happiness</option>
              <option value="sadness">Sadness</option>
              <option value="crying">Crying</option>
              <option value="tearfulness">Tearfulness</option>
              <option value="longing">Longing</option>
              <option value="empathy">Empathy</option>
              <option value="playfulness">Playfulness</option>
              <option value="trust">Trust</option>
              <option value="worry">Worry</option>
            </select>
            <input
              type="text"
              value={emoContent}
              onChange={(e) => setEmoContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && emoContent.trim()) {
                  onAddEmotionalMemory(emoKind, emoContent.trim(), emoTag);
                  setEmoContent('');
                }
              }}
              placeholder="Add something emotional you want Maya to understand..."
              className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-rose-400/50"
            />
            <button
              type="button"
              onClick={() => {
                if (!emoContent.trim()) return;
                onAddEmotionalMemory(emoKind, emoContent.trim(), emoTag);
                setEmoContent('');
              }}
              className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        )}

        <div className="divide-y divide-white/[0.06]">
          {emotionalMemories.map((item) => (
            <div key={item.id} className="py-3 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="capitalize text-rose-300 font-medium">
                    {item.kind.replace(/_/g, ' ')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-slate-300 font-mono text-[10px]">
                    {item.emotionTag.replace(/_/g, ' ')}
                  </span>
                  {item.sessionScoped && (
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[10px]">
                      SESSION
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </span>
                </div>

                {emoEditingId === item.id ? (
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={emoEditDraft}
                      onChange={(e) => setEmoEditDraft(e.target.value)}
                      className="flex-1 bg-[#06090F] border border-rose-400/40 rounded-lg px-2.5 py-1.5 text-sm text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (emoEditDraft.trim() && onEditEmotionalMemory) {
                          onEditEmotionalMemory(item.id, emoEditDraft.trim());
                        }
                        setEmoEditingId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-500 text-slate-950 text-xs font-medium flex items-center gap-1"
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
                {onEditEmotionalMemory && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmoEditingId(item.id);
                      setEmoEditDraft(item.content);
                    }}
                    aria-label="Edit emotional memory"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onDeleteEmotionalMemory && (
                  <button
                    type="button"
                    onClick={() => onDeleteEmotionalMemory(item.id)}
                    aria-label="Delete emotional memory"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}

          {emotionalMemories.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">
              {emotionalMemoryEnabled
                ? 'No emotional memories saved yet. Add preferences above whenever you choose.'
                : 'Emotional Memory is currently paused. Re-enable it above whenever you choose.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
