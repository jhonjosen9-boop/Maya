import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Download,
  FileAudio,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';

interface CreativeMediaStudioProps {
  initialTab?: 'image' | 'video' | 'music' | 'transcribe';
  onSendTranscriptToChat?: (transcript: string) => void;
}

export function CreativeMediaStudio({
  initialTab = 'image',
  onSendTranscriptToChat,
}: CreativeMediaStudioProps) {
  const [subTab, setSubTab] = useState<'image' | 'video' | 'music' | 'transcribe'>(initialTab);

  // Image state
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgModel, setImgModel] = useState<'gemini-nano-banana-2.1' | 'gemini-3.1-flash-lite-image'>('gemini-nano-banana-2.1');
  const [imgAspect, setImgAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3'>('1:1');
  const [imgSourceBase64, setImgSourceBase64] = useState<string | null>(null);
  const [imgSourceMime, setImgSourceMime] = useState<string>('image/png');
  const [imgOutputUrl, setImgOutputUrl] = useState<string | null>(null);
  const [imgCaption, setImgCaption] = useState('');
  const [imgBusy, setImgBusy] = useState(false);
  const [imgError, setImgError] = useState('');

  // Video state
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidAspect, setVidAspect] = useState<'16:9' | '9:16'>('16:9');
  const [vidImageBase64, setVidImageBase64] = useState<string | null>(null);
  const [vidImageMime, setVidImageMime] = useState<string>('image/png');
  const [vidOutputUrl, setVidOutputUrl] = useState<string | null>(null);
  const [vidBusy, setVidBusy] = useState(false);
  const [vidError, setVidError] = useState('');

  // Music state
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>('lyria-3-clip-preview');
  const [musicImageBase64, setMusicImageBase64] = useState<string | null>(null);
  const [musicImageMime, setMusicImageMime] = useState<string>('image/png');
  const [musicAudioUrl, setMusicAudioUrl] = useState<string | null>(null);
  const [musicLyrics, setMusicLyrics] = useState('');
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState('');

  // Audio transcribe state
  const [audioFileName, setAudioFileName] = useState('');
  const [transcriptText, setTranscriptText] = useState('');
  const [transcribeBusy, setTranscribeBusy] = useState(false);
  const [transcribeError, setTranscribeError] = useState('');

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    return () => {
      if (musicAudioUrl) URL.revokeObjectURL(musicAudioUrl);
      if (vidOutputUrl && vidOutputUrl.startsWith('blob:')) URL.revokeObjectURL(vidOutputUrl);
    };
  }, [musicAudioUrl, vidOutputUrl]);

  const readFileBase64 = (
    file: File,
    onDone: (base64: string, mime: string, dataUrl: string) => void
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const base64 = reader.result.split(',')[1] || '';
        onDone(base64, file.type || 'application/octet-stream', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateImage = async () => {
    if (!imgPrompt.trim() || imgBusy) return;
    setImgBusy(true);
    setImgError('');
    try {
      const res = await fetch('/api/media/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imgPrompt.trim(),
          model: imgModel,
          aspectRatio: imgAspect,
          sourceImageBase64: imgSourceBase64 || undefined,
          sourceMimeType: imgSourceBase64 ? imgSourceMime : undefined,
        }),
      });
      const data = (await res.json()) as {
        imageBase64?: string;
        mimeType?: string;
        caption?: string;
        error?: string;
      };
      if (!res.ok || !data.imageBase64) {
        throw new Error(data.error || 'Image generation failed');
      }
      setImgOutputUrl(`data:${data.mimeType || 'image/png'};base64,${data.imageBase64}`);
      setImgCaption(data.caption || '');
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Image generation failed');
    } finally {
      setImgBusy(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!vidPrompt.trim() && !vidImageBase64) return;
    if (vidBusy) return;
    setVidBusy(true);
    setVidError('');
    try {
      const res = await fetch('/api/media/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: vidPrompt.trim() || 'Animate this image with cinematic subtle motion.',
          aspectRatio: vidAspect,
          imageBase64: vidImageBase64 || undefined,
          imageMimeType: vidImageBase64 ? vidImageMime : undefined,
        }),
      });
      const data = (await res.json()) as {
        videoBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.videoBase64) {
        throw new Error(data.error || 'Video generation failed');
      }
      const bytes = Uint8Array.from(atob(data.videoBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: data.mimeType || 'video/mp4' });
      const url = URL.createObjectURL(blob);
      setVidOutputUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err) {
      setVidError(err instanceof Error ? err.message : 'Video generation failed');
    } finally {
      setVidBusy(false);
    }
  };

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim() || musicBusy) return;
    setMusicBusy(true);
    setMusicError('');
    try {
      const res = await fetch('/api/media/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          model: musicModel,
          imageBase64: musicImageBase64 || undefined,
          imageMimeType: musicImageBase64 ? musicImageMime : undefined,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        lyrics?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Music generation failed');
      }
      const bytes = Uint8Array.from(atob(data.audioBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/mp3' });
      const url = URL.createObjectURL(blob);
      setMusicAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setMusicLyrics(data.lyrics || '');
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Music generation failed');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleTranscribeUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioFileName(file.name);
    setTranscribeBusy(true);
    setTranscribeError('');
    readFileBase64(file, async (base64, mime) => {
      try {
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: mime,
          }),
        });
        const data = (await res.json()) as { text?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Transcription failed');
        setTranscriptText(data.text || '(No speech detected)');
      } catch (err) {
        setTranscribeError(err instanceof Error ? err.message : 'Transcription failed');
      } finally {
        setTranscribeBusy(false);
      }
    });
    e.target.value = '';
  };

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'image', label: 'Image Create & Edit', icon: ImageIcon },
              { id: 'video', label: 'Video & Animate', icon: Film },
              { id: 'music', label: 'Music Studio (Lyria)', icon: Music },
              { id: 'transcribe', label: 'Transcribe Audio', icon: FileAudio },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                  subTab === item.id
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-[10px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-400/25 px-2 py-1 rounded">
          Note: Image, Video &amp; Music models may require a paid GEMINI_API_KEY in Settings &gt; Secrets
        </span>
      </div>

      {/* IMAGE CREATE & EDIT */}
      {subTab === 'image' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto">
          <div className="lg:col-span-5 space-y-3 bg-[#09111B] border border-white/10 rounded-xl p-4">
            <label className="block text-xs font-medium text-slate-200">
              Image Prompt (or Edit Instruction)
            </label>
            <textarea
              rows={4}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Describe the image to generate, or upload a photo below and describe edits..."
              className="w-full bg-[#050910] border border-white/10 rounded-lg p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50 resize-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1">Model</label>
                <select
                  value={imgModel}
                  onChange={(e) =>
                    setImgModel(
                      e.target.value as 'gemini-nano-banana-2.1' | 'gemini-3.1-flash-lite-image'
                    )
                  }
                  className="w-full bg-[#050910] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (High Quality)</option>
                  <option value="gemini-3.1-flash-lite-image">Flash Lite Image (Fast)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-slate-400 mb-1">Aspect Ratio</label>
                <select
                  value={imgAspect}
                  onChange={(e) =>
                    setImgAspect(e.target.value as '1:1' | '16:9' | '9:16' | '4:3')
                  }
                  className="w-full bg-[#050910] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Widescreen</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="4:3">4:3 Standard</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#050910] border border-white/10">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                <span>{imgSourceBase64 ? 'Reference image loaded (Edit mode)' : 'Optional: Upload image to edit'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      readFileBase64(f, (b64, mime) => {
                        setImgSourceBase64(b64);
                        setImgSourceMime(mime);
                      });
                    }
                  }}
                />
              </label>
              {imgSourceBase64 && (
                <button
                  type="button"
                  onClick={() => setImgSourceBase64(null)}
                  className="text-[11px] text-rose-400 hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!imgPrompt.trim() || imgBusy}
              onClick={() => void handleGenerateImage()}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
            >
              {imgBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{imgBusy ? 'Generating...' : imgSourceBase64 ? 'Edit Image' : 'Generate Image'}</span>
            </button>

            {imgError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
                {imgError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#060B12] border border-white/10 rounded-xl p-4 flex flex-col items-center justify-center min-h-[280px]">
            {imgOutputUrl ? (
              <div className="space-y-3 w-full flex flex-col items-center">
                <img
                  src={imgOutputUrl}
                  alt="Generated output"
                  className="max-h-[340px] rounded-lg border border-white/15 object-contain"
                />
                {imgCaption && <p className="text-xs text-slate-300 text-center">{imgCaption}</p>}
                <a
                  href={imgOutputUrl}
                  download={`nova-image-${Date.now()}.png`}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-100 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Image</span>
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-500 space-y-2">
                <ImageIcon className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs">Generated or edited image will appear here.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIDEO & IMAGE ANIMATOR */}
      {subTab === 'video' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto">
          <div className="lg:col-span-5 space-y-3 bg-[#09111B] border border-white/10 rounded-xl p-4">
            <label className="block text-xs font-medium text-slate-200">
              Video Prompt / Motion Direction (gemini-omni-1.2-flash)
            </label>
            <textarea
              rows={4}
              value={vidPrompt}
              onChange={(e) => setVidPrompt(e.target.value)}
              placeholder="Describe the scene to generate, or upload a starting image to animate..."
              className="w-full bg-[#050910] border border-white/10 rounded-lg p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50 resize-none"
            />

            <div>
              <label className="block text-[10px] font-mono text-slate-400 mb-1">Aspect Ratio</label>
              <div className="grid grid-cols-2 gap-2">
                {(['16:9', '9:16'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setVidAspect(ar)}
                    className={`py-1.5 rounded-lg border text-xs font-mono ${
                      vidAspect === ar
                        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        : 'bg-[#050910] border-white/10 text-slate-400'
                    }`}
                  >
                    {ar === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#050910] border border-white/10">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                <span>{vidImageBase64 ? 'Starting frame ready (Image-to-Video)' : 'Optional: Upload image to animate'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      readFileBase64(f, (b64, mime) => {
                        setVidImageBase64(b64);
                        setVidImageMime(mime);
                      });
                    }
                  }}
                />
              </label>
              {vidImageBase64 && (
                <button
                  type="button"
                  onClick={() => setVidImageBase64(null)}
                  className="text-[11px] text-rose-400 hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={(!vidPrompt.trim() && !vidImageBase64) || vidBusy}
              onClick={() => void handleGenerateVideo()}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
            >
              {vidBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              <span>{vidBusy ? 'Rendering Video (may take ~1 min)...' : vidImageBase64 ? 'Animate Image' : 'Generate Video'}</span>
            </button>

            {vidError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
                {vidError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#060B12] border border-white/10 rounded-xl p-4 flex flex-col items-center justify-center min-h-[280px]">
            {vidOutputUrl ? (
              <div className="space-y-3 w-full flex flex-col items-center">
                <video
                  src={vidOutputUrl}
                  controls
                  autoPlay
                  loop
                  className="max-h-[340px] w-full rounded-lg border border-white/15 bg-black"
                />
                <a
                  href={vidOutputUrl}
                  download={`nova-video-${Date.now()}.mp4`}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-100 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-500 space-y-2">
                <Film className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs">Generated or animated video will play here.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MUSIC GENERATOR */}
      {subTab === 'music' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto">
          <div className="lg:col-span-5 space-y-3 bg-[#09111B] border border-white/10 rounded-xl p-4">
            <label className="block text-xs font-medium text-slate-200">
              Music Style, Mood, BPM or Lyrics Prompt
            </label>
            <textarea
              rows={4}
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder="e.g. Dreamy synthwave lo-fi beat with warm analog pads and rain ambience..."
              className="w-full bg-[#050910] border border-white/10 rounded-lg p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50 resize-none"
            />

            <div>
              <label className="block text-[10px] font-mono text-slate-400 mb-1">Lyria Model</label>
              <select
                value={musicModel}
                onChange={(e) =>
                  setMusicModel(
                    e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview'
                  )
                }
                className="w-full bg-[#050910] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-200"
              >
                <option value="lyria-3-clip-preview">Lyria 3 Clip (30s Preview)</option>
                <option value="lyria-3-pro-preview">Lyria 3 Pro (Full Track)</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#050910] border border-white/10">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                <span>{musicImageBase64 ? 'Cover image inspiration added' : 'Optional: Image-to-Music inspiration'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      readFileBase64(f, (b64, mime) => {
                        setMusicImageBase64(b64);
                        setMusicImageMime(mime);
                      });
                    }
                  }}
                />
              </label>
              {musicImageBase64 && (
                <button
                  type="button"
                  onClick={() => setMusicImageBase64(null)}
                  className="text-[11px] text-rose-400 hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!musicPrompt.trim() || musicBusy}
              onClick={() => void handleGenerateMusic()}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2"
            >
              {musicBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
              <span>{musicBusy ? 'Composing Track...' : 'Compose Music'}</span>
            </button>

            {musicError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
                {musicError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#060B12] border border-white/10 rounded-xl p-4 flex flex-col justify-center gap-3 min-h-[280px]">
            {musicAudioUrl ? (
              <div className="space-y-4 w-full">
                <audio src={musicAudioUrl} controls autoPlay className="w-full" />
                {musicLyrics && (
                  <div className="p-3 rounded-lg bg-[#0A131E] border border-white/10 text-xs text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                    {musicLyrics}
                  </div>
                )}
                <a
                  href={musicAudioUrl}
                  download={`nova-music-${Date.now()}.mp3`}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-100 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Track</span>
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-500 space-y-2">
                <Music className="w-8 h-8 mx-auto opacity-50" />
                <p className="text-xs">Generated audio track and lyrics will appear here.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* AUDIO TRANSCRIPTION */}
      {subTab === 'transcribe' && (
        <div className="flex-1 min-h-0 flex flex-col gap-4 overflow-y-auto bg-[#09111B] border border-white/10 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-100">
                Audio File Transcription (gemini-3.5-transcribe)
              </h3>
              <p className="text-xs text-slate-400">
                Upload MP3, WAV, M4A, WebM, or OGG voice recordings to get accurate Bangla/English transcripts.
              </p>
            </div>
            <label className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer flex items-center gap-2 shrink-0">
              {transcribeBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileAudio className="w-4 h-4" />
              )}
              <span>{transcribeBusy ? 'Transcribing...' : 'Upload Audio File'}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleTranscribeUpload}
              />
            </label>
          </div>

          {audioFileName && (
            <div className="text-xs font-mono text-cyan-300">File: {audioFileName}</div>
          )}

          {transcribeError && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
              {transcribeError}
            </div>
          )}

          <textarea
            rows={8}
            value={transcriptText}
            onChange={(e) => setTranscriptText(e.target.value)}
            placeholder="Transcribed speech will appear here..."
            className="w-full flex-1 bg-[#050910] border border-white/10 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/50"
          />

          {transcriptText && onSendTranscriptToChat && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onSendTranscriptToChat(transcriptText)}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Transcript to Nova</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
