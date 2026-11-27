import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertOctagon,
  BatteryCharging,
  Camera,
  Check,
  Copy,
  Cpu,
  Download,
  Flashlight,
  FolderCog,
  HardDrive,
  Home,
  Laptop,
  Lock,
  Monitor,
  Navigation,
  Power,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  AutomationAuditEntry,
  ConnectedDeviceInfo,
  PendingDeviceConfirmation,
  SmartHomeEntity,
} from '../types/stonic';

interface DevicesDashboardViewProps {
  appName: string;
  pairingCode: string;
  devices: ConnectedDeviceInfo[];
  pendingConfirmations: PendingDeviceConfirmation[];
  auditLogs: AutomationAuditEntry[];
  keepAwakeEnabled: boolean;
  lastScreenshot: string | null;
  homeAssistantUrl: string;
  homeAssistantToken: string;
  smartEntities: SmartHomeEntity[];
  loadingSmartHome: boolean;
  onRotatePairing: () => void;
  onToggleKeepAwake: () => void;
  onSendDeviceCommand: (
    command: string,
    args?: Record<string, unknown>,
    targetPlatform?: 'windows' | 'android' | 'mobile-pwa' | 'any',
    deviceId?: string
  ) => void;
  onResolveConfirmation: (confirmationId: string, approved: boolean) => void;
  onEmergencyStop: () => void;
  onUpdateSmartConfig: (url: string, token: string) => void;
  onRefreshSmartHome: () => void;
  onCallSmartService: (entityId: string, domain: string, service: string) => void;
  onOpenMobileMode: () => void;
}

export function DevicesDashboardView({
  appName,
  pairingCode,
  devices,
  pendingConfirmations,
  auditLogs,
  keepAwakeEnabled,
  lastScreenshot,
  homeAssistantUrl,
  homeAssistantToken,
  smartEntities,
  loadingSmartHome,
  onRotatePairing,
  onToggleKeepAwake,
  onSendDeviceCommand,
  onResolveConfirmation,
  onEmergencyStop,
  onUpdateSmartConfig,
  onRefreshSmartHome,
  onCallSmartService,
  onOpenMobileMode,
}: DevicesDashboardViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [appLaunchInput, setAppLaunchInput] = useState('Google Chrome');
  const [websiteInput, setWebsiteInput] = useState('https://www.youtube.com');
  const [folderOrganizePath, setFolderOrganizePath] = useState('Downloads');
  const [haUrlDraft, setHaUrlDraft] = useState(homeAssistantUrl);
  const [haTokenDraft, setHaTokenDraft] = useState(homeAssistantToken);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const wsOrigin = origin.replace(/^http/i, 'ws');
  const mobilePairUrl = `${origin}/mobile?pair=${encodeURIComponent(pairingCode)}`;
  const windowsAgentCmd = `python nova_windows_agent.py --server ${wsOrigin}/ws/device-bridge --code ${pairingCode}`;

  useEffect(() => {
    if (!pairingCode) return;
    QRCode.toDataURL(mobilePairUrl, {
      width: 164,
      margin: 1,
      color: { dark: '#e0f2fe', light: '#060c14' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [mobilePairUrl, pairingCode]);

  const copyCommand = () => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(windowsAgentCmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
      {/* Top Bar: Pairing + Sleep Prevention + Emergency Stop */}
      <section className="bg-[#0D131F] border border-cyan-500/20 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-semibold text-slate-100">
            Multi-Device Bridge &amp; Security Control Center
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Pair Windows 10/11 PCs, Android phones, and Smart Home devices securely to {appName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleKeepAwake}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              keepAwakeEnabled
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Keep Awake: {keepAwakeEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenMobileMode}
            className="px-3 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-medium text-cyan-200 flex items-center gap-1.5"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Open /mobile PWA</span>
          </button>

          <button
            type="button"
            onClick={onEmergencyStop}
            className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-rose-950/40"
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            <span>Emergency Stop (Esc)</span>
          </button>
        </div>
      </section>

      {/* Pending Security Confirmations */}
      {pendingConfirmations.length > 0 && (
        <section className="bg-amber-500/10 border border-amber-400/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-200 text-sm font-semibold">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Sensitive Action Confirmation Required ({pendingConfirmations.length})</span>
          </div>
          <div className="space-y-2">
            {pendingConfirmations.map((cfm) => (
              <div
                key={cfm.confirmationId}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#070B12] border border-amber-500/30"
              >
                <div>
                  <div className="text-xs font-mono text-amber-300">
                    {cfm.command} ({cfm.targetPlatform})
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">{cfm.reason}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onResolveConfirmation(cfm.confirmationId, true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveConfirmation(cfm.confirmationId, false)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-medium flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Deny</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pairing QR + Windows Agent Setup + Connected Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pairing & Agent Instructions */}
        <section className="lg:col-span-5 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-display font-semibold text-slate-100">
                Device Pairing Code
              </h3>
              <p className="text-[11px] text-slate-400">
                Scan QR on Android/Mobile or pass code to Windows Agent
              </p>
            </div>
            <button
              type="button"
              onClick={onRotatePairing}
              title="Rotate pairing code"
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-300"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#060A11] border border-white/[0.08]">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="Mobile pairing QR"
                className="w-28 h-28 rounded-lg border border-cyan-500/30 shrink-0"
              />
            )}
            <div className="min-w-0 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Active Token
              </div>
              <div className="text-xl font-mono font-bold tracking-widest text-cyan-300">
                {pairingCode || '...'}
              </div>
              <a
                href="/api/device/windows-agent.py"
                download="nova_windows_agent.py"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] font-medium text-cyan-200"
              >
                <Download className="w-3 h-3" />
                <span>Download Windows Agent (.py)</span>
              </a>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Windows 10/11 Launch Command</span>
              <button
                type="button"
                onClick={copyCommand}
                className="text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
              >
                {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#05080E] border border-white/[0.07] text-[10px] font-mono text-slate-300 overflow-x-auto">
              {windowsAgentCmd}
            </pre>
          </div>
        </section>

        {/* Connected Devices Live Telemetry */}
        <section className="lg:col-span-7 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-slate-100">
              Paired Devices ({devices.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-400">
              Bridge: /ws/device-bridge
            </span>
          </div>

          {devices.length === 0 ? (
            <div className="py-10 text-center rounded-xl bg-[#070B12] border border-dashed border-white/10 space-y-2 px-4">
              <Laptop className="w-7 h-7 text-cyan-400/70 mx-auto" />
              <div className="text-xs font-medium text-slate-300">
                No Windows or Android agents paired yet
              </div>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Run the Python agent on Windows 10/11 or open the QR link on your phone to stream live CPU, RAM, battery, and execute real device commands.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {devices.map((dev) => {
                const t = dev.telemetry || {};
                return (
                  <div
                    key={dev.deviceId}
                    className="p-3.5 rounded-xl bg-[#060A11] border border-cyan-500/20 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {dev.platform === 'windows' ? (
                          <Monitor className="w-4 h-4 text-cyan-400 shrink-0" />
                        ) : (
                          <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {dev.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 uppercase">
                            {dev.platform} · Online
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSendDeviceCommand('get_stats', {}, dev.platform, dev.deviceId)}
                        className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.1] text-slate-300"
                        title="Refresh telemetry"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                      {t.cpuPercent !== undefined && (
                        <div className="flex items-center gap-1.5">
                          <Cpu className="w-3 h-3 text-cyan-400" />
                          <span>CPU {t.cpuPercent}%</span>
                        </div>
                      )}
                      {t.ramUsedGb !== undefined && (
                        <div className="flex items-center gap-1.5">
                          <HardDrive className="w-3 h-3 text-sky-400" />
                          <span>
                            RAM {t.ramUsedGb}/{t.ramTotalGb} GB
                          </span>
                        </div>
                      )}
                      {t.batteryPercent !== undefined && (
                        <div className="flex items-center gap-1.5">
                          <BatteryCharging className="w-3 h-3 text-emerald-400" />
                          <span>
                            {t.batteryPercent}% {t.batteryCharging ? '⚡' : ''}
                          </span>
                        </div>
                      )}
                      {(t.wifiSsid || t.networkType) && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Wifi className="w-3 h-3 text-amber-300 shrink-0" />
                          <span className="truncate">{t.wifiSsid || t.networkType}</span>
                        </div>
                      )}
                    </div>

                    {t.activeWindow && (
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        Active: {t.activeWindow}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Windows & Android Remote Automation Decks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Windows 10/11 Controls */}
        <section className="lg:col-span-7 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-display font-semibold text-slate-100">
            Windows 10/11 PC Automation &amp; File Controls
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={appLaunchInput}
                onChange={(e) => setAppLaunchInput(e.target.value)}
                placeholder="App name..."
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={() => onSendDeviceCommand('open_app', { value: appLaunchInput }, 'windows')}
                className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => onSendDeviceCommand('close_app', { value: appLaunchInput }, 'windows')}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-200 text-xs"
              >
                Close
              </button>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={websiteInput}
                onChange={(e) => setWebsiteInput(e.target.value)}
                placeholder="Website URL..."
                className="flex-1 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={() => onSendDeviceCommand('open_website', { value: websiteInput }, 'windows')}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-slate-100"
              >
                Browse
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { label: 'Screenshot', cmd: 'screenshot', icon: Camera },
              { label: 'Vol +', cmd: 'volume_set', args: { value: '75' }, icon: Volume2 },
              { label: 'Mute', cmd: 'mute_toggle', icon: VolumeX },
              { label: 'Bright 75%', cmd: 'brightness_set', args: { value: '75' }, icon: Sun },
              { label: 'Minimize', cmd: 'minimize_window', args: { value: appLaunchInput }, icon: Monitor },
              { label: 'Maximize', cmd: 'maximize_window', args: { value: appLaunchInput }, icon: Monitor },
              { label: 'Lock PC', cmd: 'lock_windows', icon: Lock },
              { label: 'Sleep PC', cmd: 'sleep_pc', icon: Power },
              { label: 'Restart PC', cmd: 'restart_pc', icon: Power },
              { label: 'Shutdown PC', cmd: 'shutdown_pc', icon: Power },
            ].map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => onSendDeviceCommand(btn.cmd, btn.args || {}, 'windows')}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-cyan-500/15 border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
                >
                  <Icon className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
            <input
              type="text"
              value={folderOrganizePath}
              onChange={(e) => setFolderOrganizePath(e.target.value)}
              placeholder="Folder (e.g. Downloads)"
              className="w-44 bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() =>
                onSendDeviceCommand('organize_folder', { value: folderOrganizePath }, 'windows')
              }
              className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <FolderCog className="w-3.5 h-3.5 text-amber-300" />
              <span>Organize Folder</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onSendDeviceCommand('flashlight_toggle', {}, 'any')
              }
              className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <Flashlight className="w-3.5 h-3.5 text-emerald-300" />
              <span>Android Torch</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onSendDeviceCommand('open_navigation', { value: 'Home' }, 'android')
              }
              className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5 text-sky-300" />
              <span>Navigate Android</span>
            </button>
          </div>

          {lastScreenshot && (
            <div className="pt-2 space-y-1.5">
              <div className="text-[11px] font-mono text-cyan-300">Latest Windows Screenshot</div>
              <img
                src={lastScreenshot}
                alt="Windows Screenshot"
                className="w-full max-h-56 object-contain rounded-xl border border-white/10 bg-black"
              />
            </div>
          )}
        </section>

        {/* Smart Home (Home Assistant) + Audit Log */}
        <section className="lg:col-span-5 bg-[#0D131F] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-display font-semibold text-slate-100">
                Smart Home (Home Assistant)
              </h3>
            </div>
            <button
              type="button"
              disabled={loadingSmartHome}
              onClick={() => {
                onUpdateSmartConfig(haUrlDraft, haTokenDraft);
                onRefreshSmartHome();
              }}
              className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-cyan-300"
            >
              {loadingSmartHome ? 'Syncing...' : 'Sync Entities'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <input
              type="url"
              value={haUrlDraft}
              onChange={(e) => setHaUrlDraft(e.target.value)}
              placeholder="http://homeassistant.local:8123"
              className="bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
            <input
              type="password"
              value={haTokenDraft}
              onChange={(e) => setHaTokenDraft(e.target.value)}
              onBlur={() => onUpdateSmartConfig(haUrlDraft, haTokenDraft)}
              placeholder="Long-Lived Access Token"
              className="bg-[#06090F] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>

          {smartEntities.length > 0 ? (
            <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
              {smartEntities.map((ent) => {
                const isOn = ent.state === 'on' || ent.state === 'unlocked';
                return (
                  <button
                    key={ent.entity_id}
                    type="button"
                    onClick={() =>
                      onCallSmartService(
                        ent.entity_id,
                        ent.domain,
                        isOn ? 'turn_off' : 'turn_on'
                      )
                    }
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      isOn
                        ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-100'
                        : 'bg-[#06090F] border-white/[0.08] text-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-medium truncate">{ent.friendlyName}</div>
                    <div className="text-[10px] font-mono uppercase text-slate-400">
                      {ent.domain} · {ent.state}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              Enter your Home Assistant URL and Long-Lived Token above to control lights, switches, fans, and climate devices via voice or tap.
            </p>
          )}

          {/* Security & Automation Audit Log */}
          <div className="pt-3 border-t border-white/[0.08] space-y-2">
            <div className="text-xs font-mono text-slate-400 uppercase">
              Security &amp; Automation Audit Log
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {auditLogs.length === 0 ? (
                <div className="text-[11px] text-slate-500">No device events recorded yet.</div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#060A11] border border-white/[0.05] text-[10px]"
                  >
                    <span className="font-mono text-cyan-300 truncate">
                      {log.command} · {log.detail}
                    </span>
                    <span
                      className={`uppercase font-mono shrink-0 ${
                        log.status === 'emergency_stopped' || log.status === 'error'
                          ? 'text-rose-400'
                          : log.status === 'pending_confirm'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
