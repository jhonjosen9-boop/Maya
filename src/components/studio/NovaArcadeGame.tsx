import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { loadBestArcadeScore, saveArcadeScoreToFirestore } from '../../lib/firebase';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
type ArcadeMode = 'standard' | 'overdrive';

interface EnemyDrone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
}

interface Bolt {
  x: number;
  y: number;
  vy: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface NovaArcadeGameProps {
  authUser: User | null;
}

export function NovaArcadeGame({ authUser }: NovaArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [mode, setMode] = useState<ArcadeMode>('standard');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [shields, setShields] = useState(3);
  const [highScore, setHighScore] = useState<number>(() => {
    const saved = Number(localStorage.getItem('nova_arcade_best') || '0');
    return Number.isFinite(saved) ? saved : 0;
  });
  const [muted, setMuted] = useState(false);

  const stateRef = useRef({
    phase: 'TITLE_MENU' as GamePhase,
    mode: 'standard' as ArcadeMode,
    playerX: 320,
    targetX: null as number | null,
    keys: { left: false, right: false, fire: false },
    bolts: [] as Bolt[],
    enemies: [] as EnemyDrone[],
    sparks: [] as Spark[],
    score: 0,
    wave: 1,
    shields: 3,
    spawnTimer: 0,
    cooldown: 0,
  });

  useEffect(() => {
    stateRef.current.phase = phase;
  }, [phase]);

  useEffect(() => {
    stateRef.current.mode = mode;
  }, [mode]);

  useEffect(() => {
    if (!authUser) return;
    void loadBestArcadeScore(authUser.uid, mode)
      .then((cloudBest) => {
        setHighScore((prev) => {
          const best = Math.max(prev, cloudBest);
          localStorage.setItem('nova_arcade_best', String(best));
          return best;
        });
      })
      .catch(() => {});
  }, [authUser, mode]);

  const playTone = useCallback(
    (freq: number, dur: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
      if (muted) return;
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioContext();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') void ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(gainVal, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + dur);
      } catch {
        // audio optional
      }
    },
    [muted]
  );

  const startGame = useCallback(() => {
    const s = stateRef.current;
    s.playerX = 320;
    s.targetX = null;
    s.bolts = [];
    s.enemies = [];
    s.sparks = [];
    s.score = 0;
    s.wave = 1;
    s.shields = mode === 'overdrive' ? 2 : 3;
    s.spawnTimer = 0.2;
    s.cooldown = 0;
    setScore(0);
    setWave(1);
    setShields(s.shields);
    setPhase('PLAYING');
    playTone(520, 0.14, 'triangle', 0.1);
  }, [mode, playTone]);

  const finishGame = useCallback(
    (finalScore: number, reachedWave: number) => {
      setPhase('GAME_OVER');
      playTone(130, 0.35, 'sawtooth', 0.1);
      setHighScore((prev) => {
        const nextBest = Math.max(prev, finalScore);
        localStorage.setItem('nova_arcade_best', String(nextBest));
        return nextBest;
      });
      if (authUser) {
        void saveArcadeScoreToFirestore(authUser.uid, finalScore, reachedWave, mode).catch(() => {});
      }
    },
    [authUser, mode, playTone]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = stateRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') s.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') s.keys.right = true;
      if (e.key === ' ') {
        if (s.phase === 'PLAYING') {
          e.preventDefault();
          s.keys.fire = true;
        }
      }
      if ((e.key === 'p' || e.key === 'P') && (s.phase === 'PLAYING' || s.phase === 'PAUSED')) {
        setPhase((prev) => (prev === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const s = stateRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') s.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') s.keys.right = false;
      if (e.key === ' ') s.keys.fire = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      rafId = requestAnimationFrame(step);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const w = canvas.width;
      const h = canvas.height;
      const s = stateRef.current;

      ctx.fillStyle = '#050911';
      ctx.fillRect(0, 0, w, h);

      // Subtle star grid
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < w; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 40; gy < h; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      if (s.phase === 'PLAYING') {
        const moveSpeed = 340;
        if (s.keys.left) {
          s.playerX -= moveSpeed * dt;
          s.targetX = null;
        }
        if (s.keys.right) {
          s.playerX += moveSpeed * dt;
          s.targetX = null;
        }
        if (s.targetX !== null) {
          const diff = s.targetX - s.playerX;
          s.playerX += diff * Math.min(1, dt * 14);
        }
        s.playerX = Math.max(24, Math.min(w - 24, s.playerX));

        s.cooldown -= dt;
        if (s.keys.fire && s.cooldown <= 0) {
          s.bolts.push({ x: s.playerX, y: h - 42, vy: -520 });
          s.cooldown = s.mode === 'overdrive' ? 0.14 : 0.2;
          playTone(760, 0.06, 'square', 0.05);
        }

        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          const speedBoost = (s.mode === 'overdrive' ? 1.4 : 1) * (1 + s.wave * 0.12);
          const isArmored = Math.random() < Math.min(0.4, s.wave * 0.05);
          s.enemies.push({
            x: 28 + Math.random() * (w - 56),
            y: -20,
            vx: (Math.random() - 0.5) * 45,
            vy: (75 + Math.random() * 45) * speedBoost,
            radius: isArmored ? 18 : 13,
            hp: isArmored ? 2 : 1,
            maxHp: isArmored ? 2 : 1,
          });
          s.spawnTimer = Math.max(0.28, (s.mode === 'overdrive' ? 0.65 : 0.95) - s.wave * 0.05);
        }

        s.bolts = s.bolts.filter((b) => {
          b.y += b.vy * dt;
          return b.y > -12;
        });

        for (let i = s.enemies.length - 1; i >= 0; i--) {
          const en = s.enemies[i];
          en.x += en.vx * dt;
          en.y += en.vy * dt;
          if (en.x < en.radius || en.x > w - en.radius) en.vx *= -1;

          // Check bolt hits
          let destroyed = false;
          for (let j = s.bolts.length - 1; j >= 0; j--) {
            const b = s.bolts[j];
            if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + 5) {
              s.bolts.splice(j, 1);
              en.hp -= 1;
              if (en.hp <= 0) {
                destroyed = true;
                s.score += en.maxHp * 25;
                const nextWave = Math.floor(s.score / 250) + 1;
                if (nextWave !== s.wave) {
                  s.wave = nextWave;
                  setWave(nextWave);
                }
                setScore(s.score);
                playTone(260, 0.1, 'triangle', 0.08);
                for (let k = 0; k < 8; k++) {
                  const ang = (Math.PI * 2 * k) / 8;
                  s.sparks.push({
                    x: en.x,
                    y: en.y,
                    vx: Math.cos(ang) * 90,
                    vy: Math.sin(ang) * 90,
                    life: 0.32,
                    color: '#22d3ee',
                  });
                }
              }
              break;
            }
          }

          if (destroyed) {
            s.enemies.splice(i, 1);
            continue;
          }

          if (en.y > h - 18) {
            s.enemies.splice(i, 1);
            s.shields -= 1;
            setShields(Math.max(0, s.shields));
            playTone(150, 0.18, 'sawtooth', 0.09);
            if (s.shields <= 0) {
              finishGame(s.score, s.wave);
              break;
            }
          }
        }

        s.sparks = s.sparks.filter((sp) => {
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.life -= dt;
          return sp.life > 0;
        });
      }

      // Draw sparks
      for (const sp of s.sparks) {
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = Math.max(0, sp.life * 3);
        ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      // Draw bolts
      ctx.fillStyle = '#67e8f9';
      for (const b of s.bolts) {
        ctx.fillRect(b.x - 2, b.y - 8, 4, 14);
      }

      // Draw enemies
      for (const en of s.enemies) {
        ctx.beginPath();
        ctx.arc(en.x, en.y, en.radius, 0, Math.PI * 2);
        ctx.fillStyle = en.maxHp > 1 ? '#f59e0b' : '#f43f5e';
        ctx.fill();
        ctx.strokeStyle = '#ffffff44';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Draw player ship
      const px = s.playerX;
      const py = h - 26;
      ctx.beginPath();
      ctx.moveTo(px, py - 14);
      ctx.lineTo(px + 16, py + 10);
      ctx.lineTo(px - 16, py + 10);
      ctx.closePath();
      ctx.fillStyle = '#22d3ee';
      ctx.fill();
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [finishGame, playTone]);

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* Compact Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#09111B] border border-white/10">
        <div className="flex items-center gap-4 text-xs font-mono">
          <span className="text-cyan-300 font-semibold">SCORE: {score}</span>
          <span className="text-slate-300">WAVE: {wave}</span>
          <span className="text-emerald-300">SHIELDS: {shields}</span>
          <span className="text-amber-300 flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5" />
            <span>BEST: {highScore}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <button
              type="button"
              onClick={() => setPhase((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'))}
              className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs text-slate-200 flex items-center justify-center gap-1"
            >
              {phase === 'PLAYING' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Unmute SFX' : 'Mute SFX'}
            className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-slate-200 flex items-center justify-center"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
          </button>
        </div>
      </div>

      {/* Playable 2D Canvas */}
      <div className="relative flex-1 min-h-[300px] rounded-xl overflow-hidden border border-cyan-500/25 bg-[#050911] flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          onPointerMove={(e) => {
            if (stateRef.current.phase !== 'PLAYING') return;
            const rect = e.currentTarget.getBoundingClientRect();
            const normX = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
            stateRef.current.targetX = normX;
          }}
          onPointerDown={() => {
            if (stateRef.current.phase === 'PLAYING') {
              stateRef.current.keys.fire = true;
            }
          }}
          onPointerUp={() => {
            stateRef.current.keys.fire = false;
          }}
          className="w-full h-full object-contain touch-none select-none cursor-crosshair"
        />

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#050911]/90 flex flex-col items-center justify-center p-6 text-center gap-4">
            <div>
              <h3 className="text-xl font-display font-bold text-cyan-300 tracking-wide">
                AEGIS CORE DEFENSE
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Move with Arrow Keys / A-D or Mouse/Touch · Space or Tap to Fire
              </p>
            </div>

            <div className="flex items-center gap-2">
              {(['standard', 'overdrive'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`min-h-[44px] px-4 rounded-xl border text-xs font-mono uppercase ${
                    mode === m
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={startGame}
              className="min-h-[44px] px-7 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-2"
            >
              <Play className="w-4 h-4" />
              <span>Start Mission</span>
            </button>
          </div>
        )}

        {phase === 'PAUSED' && (
          <div className="absolute inset-0 bg-[#050911]/80 flex flex-col items-center justify-center gap-3">
            <div className="text-lg font-display font-bold text-slate-100">PAUSED</div>
            <button
              type="button"
              onClick={() => setPhase('PLAYING')}
              className="min-h-[44px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-2"
            >
              <Play className="w-4 h-4" />
              <span>Resume</span>
            </button>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#050911]/92 flex flex-col items-center justify-center p-6 text-center gap-3">
            <div className="text-lg font-display font-bold text-rose-400">CORE BREACHED</div>
            <div className="text-sm font-mono text-slate-200">
              Final Score: <span className="text-cyan-300 font-bold">{score}</span> · Wave {wave}
            </div>
            {authUser && (
              <div className="text-[11px] text-emerald-300">
                Best score synced to your Google account.
              </div>
            )}
            <button
              type="button"
              onClick={startGame}
              className="min-h-[44px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Responsive Touch Controls Bar */}
      {phase === 'PLAYING' && (
        <div className="flex sm:hidden items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={() => {
                stateRef.current.keys.left = true;
              }}
              onPointerUp={() => {
                stateRef.current.keys.left = false;
              }}
              onPointerLeave={() => {
                stateRef.current.keys.left = false;
              }}
              className="min-w-[56px] min-h-[44px] rounded-xl bg-white/10 text-slate-100 font-mono text-sm"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => {
                stateRef.current.keys.right = true;
              }}
              onPointerUp={() => {
                stateRef.current.keys.right = false;
              }}
              onPointerLeave={() => {
                stateRef.current.keys.right = false;
              }}
              className="min-w-[56px] min-h-[44px] rounded-xl bg-white/10 text-slate-100 font-mono text-sm"
            >
              ▶
            </button>
          </div>
          <button
            type="button"
            onPointerDown={() => {
              stateRef.current.keys.fire = true;
            }}
            onPointerUp={() => {
              stateRef.current.keys.fire = false;
            }}
            onPointerLeave={() => {
              stateRef.current.keys.fire = false;
            }}
            className="min-w-[96px] min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-semibold text-xs"
          >
            FIRE
          </button>
        </div>
      )}
    </div>
  );
}
