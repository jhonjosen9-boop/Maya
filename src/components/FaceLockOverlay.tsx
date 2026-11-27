import { useEffect, useRef, useState } from 'react';
import { Camera, Delete, Lock, ShieldCheck, Unlock } from 'lucide-react';

interface FaceLockOverlayProps {
  appName: string;
  faceLockEnabled: boolean;
  faceReferenceImage: string | null;
  pinCode: string;
  userName: string;
  onUnlock: () => void;
}

export function FaceLockOverlay({
  appName,
  faceLockEnabled,
  faceReferenceImage,
  pinCode,
  userName,
  onUnlock,
}: FaceLockOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('Verify your face or enter your 6-digit backup passcode.');
  const [errorMsg, setErrorMsg] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (faceLockEnabled && faceReferenceImage) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 } })
        .then((stream) => {
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
          setCameraReady(true);
        })
        .catch(() => {
          setCameraReady(false);
          setStatusMsg('Camera unavailable. Use your 6-digit backup passcode.');
        });
    }

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [faceLockEnabled, faceReferenceImage]);

  const handleDigit = (digit: string) => {
    setErrorMsg('');
    if (pinInput.length >= 6) return;
    const next = pinInput + digit;
    setPinInput(next);
    if (next.length === 6) {
      if (next === pinCode) {
        onUnlock();
      } else {
        setErrorMsg('Incorrect 6-digit passcode.');
        setTimeout(() => setPinInput(''), 350);
      }
    }
  };

  const handleFaceVerify = async () => {
    if (!videoRef.current || !faceReferenceImage) return;
    setVerifying(true);
    setErrorMsg('');
    setStatusMsg('Comparing live webcam frame against local encrypted face print...');

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const liveImage = canvas.toDataURL('image/jpeg', 0.85);

      const res = await fetch('/api/face-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceImage: faceReferenceImage,
          liveImage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');

      if (data.match) {
        setStatusMsg('Face verified.');
        onUnlock();
      } else {
        setErrorMsg(data.reason || 'Face did not match enrolled profile.');
        setStatusMsg('Try again or enter your 6-digit passcode.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Face verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#04060B]/96 backdrop-blur-2xl flex items-center justify-center p-6">
      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-2 gap-8 bg-[#0B111C] border border-white/10 rounded-2xl p-8">
        {/* Left: Face Recognition Panel */}
        <div className="flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Lock className="w-3.5 h-3.5 text-sky-400" />
              <span>{appName} Face Lock</span>
              <span aria-hidden="true">·</span>
              <span>Local Profile</span>
            </div>
            <h2 className="mt-2 text-2xl font-display font-semibold text-slate-100">
              Locked for {userName}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">{statusMsg}</p>
          </div>

          <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#06090F] border border-white/10 flex items-center justify-center">
            {faceReferenceImage ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover scale-x-[-1]"
              />
            ) : (
              <div className="text-center px-6">
                <ShieldCheck className="w-9 h-9 text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-400">
                  No Face Print enrolled yet. Unlock with your 6-digit PIN and enroll your face in Settings.
                </p>
              </div>
            )}
          </div>

          {faceReferenceImage && (
            <button
              type="button"
              disabled={!cameraReady || verifying}
              onClick={handleFaceVerify}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-medium text-sm transition-colors flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" />
              <span>{verifying ? 'Scanning Face...' : 'Verify Face to Unlock'}</span>
            </button>
          )}
        </div>

        {/* Right: 6-Digit Backup PIN Pad */}
        <div className="flex flex-col justify-between border-t md:border-t-0 md:border-l border-white/[0.08] pt-6 md:pt-0 md:pl-8">
          <div>
            <div className="text-sm font-medium text-slate-200">6-Digit Backup Passcode</div>
            <p className="text-xs text-slate-500 mt-0.5">Default PIN is 123456 until changed in Settings.</p>

            <div className="mt-5 flex items-center justify-center gap-3">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={idx}
                  className={`w-9 h-11 rounded-lg border flex items-center justify-center font-mono text-lg transition-colors ${
                    pinInput[idx]
                      ? 'border-sky-400 bg-sky-500/10 text-sky-200'
                      : 'border-white/10 bg-white/[0.02] text-slate-600'
                  }`}
                >
                  {pinInput[idx] ? '•' : ''}
                </div>
              ))}
            </div>

            {errorMsg && (
              <p className="mt-3 text-center text-xs text-rose-400">{errorMsg}</p>
            )}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                className="py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] text-base font-mono text-slate-100 transition-colors"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPinInput('')}
              className="py-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.07] border border-white/[0.06] text-xs text-slate-400 transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.06] text-base font-mono text-slate-100 transition-colors"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPinInput((p) => p.slice(0, -1))}
              aria-label="Backspace"
              className="py-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.07] border border-white/[0.06] flex items-center justify-center text-slate-300 transition-colors"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <Unlock className="w-3 h-3" />
            <span>Face print & passcode stay strictly in local browser storage</span>
          </div>
        </div>
      </div>
    </div>
  );
}
