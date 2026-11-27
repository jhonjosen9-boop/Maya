import { useState } from 'react';
import {
  Cpu,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  MessageSquare,
  Music,
  Play,
  Plus,
  Search,
  Send,
  Terminal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { QuickMessageDraft, VirtualFile, WorkspaceApp } from '../types/stonic';
import { LiveSystemStats } from '../utils/systemStats';

interface WorkspaceViewProps {
  appName: string;
  apps: WorkspaceApp[];
  files: VirtualFile[];
  messages: QuickMessageDraft[];
  mediaQuery: string | null;
  systemStats: LiveSystemStats | null;
  onToggleApp: (appId: string, openState?: boolean) => void;
  onCreateFolder: (name: string) => void;
  onCreateFile: (name: string, content: string, parentId: string | null) => void;
  onDeleteFile: (id: string) => void;
  onSendQuickMessage: (recipient: string, channel: 'WhatsApp' | 'Email', body: string) => void;
  onPlayMedia: (query: string) => void;
  onRefreshStats: () => void;
  onAskStonic: (command: string) => void;
}

export function WorkspaceView({
  appName,
  apps,
  files,
  messages,
  mediaQuery,
  systemStats,
  onToggleApp,
  onCreateFolder,
  onCreateFile,
  onDeleteFile,
  onSendQuickMessage,
  onPlayMedia,
  onRefreshStats,
  onAskStonic,
}: WorkspaceViewProps) {
  const [appFilter, setAppFilter] = useState<'all' | 'open'>('all');
  const [fileSearch, setFileSearch] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileContent, setNewFileContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<VirtualFile | null>(null);
  const [msgRecipient, setMsgRecipient] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgChannel, setMsgChannel] = useState<'WhatsApp' | 'Email'>('WhatsApp');
  const [mediaInput, setMediaInput] = useState('');

  const openApps = apps.filter((a) => a.isOpen);
  const displayedApps = appFilter === 'open' ? openApps : apps;

  const filteredFiles = files.filter((f) =>
    f.name.toLowerCase().includes(fileSearch.trim().toLowerCase()) ||
    (f.content || '').toLowerCase().includes(fileSearch.trim().toLowerCase())
  );

  const handleCreateFolderSubmit = () => {
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim());
    setNewFolderName('');
  };

  const handleCreateFileSubmit = () => {
    if (!newFileName.trim()) return;
    onCreateFile(newFileName.trim(), newFileContent.trim(), null);
    setNewFileName('');
    setNewFileContent('');
  };

  const handleMessageSubmit = () => {
    if (!msgRecipient.trim() || !msgBody.trim()) return;
    onSendQuickMessage(msgRecipient.trim(), msgChannel, msgBody.trim());
    setMsgRecipient('');
    setMsgBody('');
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
      {/* Live System Telemetry Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#0D131F] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Processor Cores</span>
            <Cpu className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="mt-2 text-lg font-mono font-semibold text-slate-100 tabular-nums">
            {systemStats ? `${systemStats.cores} Logical` : 'Scanning...'}
          </div>
        </div>

        <div className="bg-[#0D131F] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Device Memory</span>
            <HardDrive className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="mt-2 text-lg font-mono font-semibold text-slate-100 tabular-nums">
            {systemStats ? systemStats.memoryGb : 'Scanning...'}
          </div>
        </div>

        <div className="bg-[#0D131F] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Power & Battery</span>
            <Terminal className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="mt-2 text-lg font-mono font-semibold text-slate-100 tabular-nums">
            {systemStats ? `${systemStats.batteryLevel}` : 'Checking...'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{systemStats?.batteryCharging}</div>
        </div>

        <div className="bg-[#0D131F] border border-white/[0.08] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Network Status</span>
            <Wifi className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-sm font-mono font-medium text-slate-100 truncate">
              {systemStats ? systemStats.networkType : 'Checking...'}
            </span>
            <button
              type="button"
              onClick={onRefreshStats}
              className="text-xs text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
            >
              Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Apps & Media Deck */}
        <div className="lg:col-span-7 space-y-6">
          {/* Desktop App Launcher */}
          <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-100">
                  Desktop Apps & Active Windows
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Say &ldquo;Open Spotify&rdquo; or &ldquo;Close all Chrome windows&rdquo;, or launch directly below.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-white/[0.04] rounded-lg">
                <button
                  type="button"
                  onClick={() => setAppFilter('all')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    appFilter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({apps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAppFilter('open')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    appFilter === 'open' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Running ({openApps.length})
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {displayedApps.map((appItem) => (
                <div
                  key={appItem.id}
                  className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${
                    appItem.isOpen
                      ? 'bg-sky-500/[0.07] border-sky-400/30'
                      : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-100 truncate">{appItem.name}</div>
                      <div className="text-[11px] text-slate-500 capitalize">
                        {appItem.category} · {appItem.isOpen ? 'Running' : 'Idle'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onToggleApp(appItem.id)}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                        appItem.isOpen
                          ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200'
                      }`}
                    >
                      {appItem.isOpen ? 'Close' : 'Open'}
                    </button>
                    {appItem.webUrl.startsWith('http') && (
                      <a
                        href={appItem.webUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Launch ${appItem.name} in browser tab`}
                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-slate-400 hover:text-white transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Media & YouTube / Music Deck */}
          <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-sky-400" />
                <h2 className="text-base font-display font-semibold text-slate-100">
                  Media & YouTube Player
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onAskStonic('Play lo-fi chill beats for focus')}
                className="text-xs text-sky-400 hover:text-sky-300"
              >
                Play Lo-Fi Radio
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={mediaInput}
                onChange={(e) => setMediaInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && mediaInput.trim()) {
                    onPlayMedia(mediaInput.trim());
                    setMediaInput('');
                  }
                }}
                placeholder="Search a song or YouTube topic..."
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
              />
              <button
                type="button"
                onClick={() => {
                  if (mediaInput.trim()) {
                    onPlayMedia(mediaInput.trim());
                    setMediaInput('');
                  }
                }}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Play</span>
              </button>
            </div>

            {mediaQuery ? (
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>
                    Active media query: <strong className="text-white">{mediaQuery}</strong>
                  </span>
                  <div className="flex items-center gap-3">
                    <a
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(mediaQuery)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:text-sky-300 flex items-center gap-1"
                    >
                      <span>Open YouTube</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={`https://open.spotify.com/search/${encodeURIComponent(mediaQuery)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                    >
                      <span>Open Spotify</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-white/10 bg-black">
                  <iframe
                    title={`YouTube player for ${mediaQuery}`}
                    className="w-full h-full"
                    src={`https://www.youtube.com/embed?listType=search&list=${encodeURIComponent(mediaQuery)}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            ) : (
              <div className="mt-4 py-6 text-center rounded-xl border border-dashed border-white/10 text-xs text-slate-500">
                No active media stream. Tell {appName} &ldquo;Play a song&rdquo; or search above.
              </div>
            )}
          </section>
        </div>

        {/* Right: Local File Vault & Quick Messaging */}
        <div className="lg:col-span-5 space-y-6">
          {/* Local File & Folder Vault */}
          <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
              <div>
                <h2 className="text-base font-display font-semibold text-slate-100">
                  Local File & Folder Vault
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Voice commands like &ldquo;Create a folder&rdquo; or &ldquo;Find my notes&rdquo; update this vault.
                </p>
              </div>
            </div>

            <div className="mt-3 relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                placeholder="Search local files & folders..."
                className="w-full bg-[#06090F] border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
              />
            </div>

            {/* Quick create folder or file */}
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
              />
              <button
                type="button"
                onClick={handleCreateFolderSubmit}
                className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 flex items-center gap-1 shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Folder</span>
              </button>
            </div>

            <div className="mt-3 space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {filteredFiles.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.04]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedFile(item)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    {item.type === 'folder' ? (
                      <Folder className="w-4 h-4 text-sky-400 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.type === 'folder' ? 'Folder' : 'File'} ·{' '}
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteFile(item.id)}
                    aria-label={`Delete ${item.name}`}
                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {filteredFiles.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-4">No matching files or folders.</p>
              )}
            </div>

            {selectedFile && (
              <div className="mt-3 p-3 rounded-xl bg-[#06090F] border border-white/10">
                <div className="flex items-center justify-between text-xs font-medium text-slate-200">
                  <span>{selectedFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(null)}
                    className="text-slate-500 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-400 whitespace-pre-wrap">
                  {selectedFile.content || (selectedFile.type === 'folder' ? 'Empty folder' : 'No content')}
                </p>
              </div>
            )}

            <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="New note filename (e.g. Tasks.txt)"
                  className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
                />
                <button
                  type="button"
                  onClick={handleCreateFileSubmit}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save File</span>
                </button>
              </div>
              <textarea
                rows={2}
                value={newFileContent}
                onChange={(e) => setNewFileContent(e.target.value)}
                placeholder="Optional file contents..."
                className="w-full bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50 resize-none"
              />
            </div>
          </section>

          {/* Quick WhatsApp / Email Composer */}
          <section className="bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <h2 className="text-base font-display font-semibold text-slate-100">
                  Quick Message Dispatch
                </h2>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-white/[0.04] rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setMsgChannel('WhatsApp')}
                  className={`px-2.5 py-1 rounded-md ${
                    msgChannel === 'WhatsApp' ? 'bg-white/10 text-white' : 'text-slate-400'
                  }`}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => setMsgChannel('Email')}
                  className={`px-2.5 py-1 rounded-md ${
                    msgChannel === 'Email' ? 'bg-white/10 text-white' : 'text-slate-400'
                  }`}
                >
                  Email
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <input
                type="text"
                value={msgRecipient}
                onChange={(e) => setMsgRecipient(e.target.value)}
                placeholder={msgChannel === 'WhatsApp' ? 'Contact name or phone...' : 'Email address...'}
                className="w-full bg-[#06090F] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
              />
              <textarea
                rows={2}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Type or voice-dictate a short message..."
                className="w-full bg-[#06090F] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50 resize-none"
              />
              <button
                type="button"
                onClick={handleMessageSubmit}
                className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Queue {msgChannel} Message</span>
              </button>
            </div>

            {messages.length > 0 && (
              <div className="mt-4 space-y-2 max-h-40 overflow-y-auto">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs"
                  >
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="font-medium">
                        {m.channel} → {m.recipient}
                      </span>
                      <a
                        href={
                          m.channel === 'WhatsApp'
                            ? `https://wa.me/?text=${encodeURIComponent(`${m.recipient}: ${m.body}`)}`
                            : `mailto:${encodeURIComponent(m.recipient)}?body=${encodeURIComponent(m.body)}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-400 hover:text-sky-300 flex items-center gap-1"
                      >
                        <span>Send via {m.channel}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <p className="mt-1 text-slate-400">{m.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
