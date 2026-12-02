import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

export type BridgePlatform = 'windows' | 'android' | 'mobile-pwa';

export interface BridgeDeviceRecord {
  deviceId: string;
  name: string;
  platform: BridgePlatform;
  online: boolean;
  lastSeen: string;
  capabilities: string[];
  telemetry: Record<string, unknown>;
}

export interface PendingConfirmationRecord {
  confirmationId: string;
  command: string;
  args: Record<string, unknown>;
  targetPlatform: BridgePlatform | 'any';
  deviceId?: string;
  reason: string;
  createdAt: string;
}

export interface AuditRecord {
  id: string;
  command: string;
  targetPlatform: string;
  status: 'executed' | 'pending_confirm' | 'rejected' | 'emergency_stopped' | 'error';
  detail: string;
  timestamp: string;
}

const SENSITIVE_COMMANDS = new Set([
  'shutdown_pc',
  'restart_pc',
  'sleep_pc',
  'lock_windows',
  'close_app',
  'delete_file',
  'move_file',
  'clipboard_set',
  'wifi_toggle',
]);

const COMMAND_REASONS: Record<string, string> = {
  shutdown_pc: 'Shuts down your Windows PC completely.',
  restart_pc: 'Restarts your Windows PC.',
  sleep_pc: 'Puts your Windows PC to sleep.',
  lock_windows: 'Locks your Windows desktop session.',
  close_app: 'Closes a running application window.',
  delete_file: 'Deletes a file or folder (requires explicit approval).',
  move_file: 'Moves a file to a new path.',
  clipboard_set: 'Modifies system clipboard contents.',
  wifi_toggle: 'Changes system Wi-Fi radio state.',
};

function generatePairingCode(): string {
  return `NOVA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function validateHomeAssistantUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata SSRF endpoint
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setupDeviceBridge(
  app: Express,
  server: http.Server,
  liveWss: WebSocketServer,
  rootDir: string,
  browserWss?: WebSocketServer
) {
  let pairingCode = generatePairingCode();
  const agents = new Map<string, { ws: WebSocket; info: BridgeDeviceRecord }>();
  const hudSockets = new Set<WebSocket>();
  const pendingConfirmations = new Map<string, PendingConfirmationRecord>();
  const auditLogs: AuditRecord[] = [];

  const pushAudit = (
    command: string,
    targetPlatform: string,
    status: AuditRecord['status'],
    detail: string
  ) => {
    const entry: AuditRecord = {
      id: `aud-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      command,
      targetPlatform,
      status,
      detail,
      timestamp: new Date().toISOString(),
    };
    auditLogs.unshift(entry);
    if (auditLogs.length > 80) auditLogs.length = 80;
    return entry;
  };

  const getPublicState = () => ({
    pairingCode,
    devices: Array.from(agents.values()).map((a) => a.info),
    pendingConfirmations: Array.from(pendingConfirmations.values()),
    auditLogs: auditLogs.slice(0, 40),
  });

  const broadcastToHuds = (payload: Record<string, unknown>) => {
    const encoded = JSON.stringify(payload);
    for (const ws of hudSockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  };

  const broadcastState = () => {
    broadcastToHuds({ type: 'bridge_state', ...getPublicState() });
  };

  const findTargetAgent = (targetPlatform?: string, deviceId?: string) => {
    if (deviceId && agents.has(deviceId)) {
      return agents.get(deviceId)!;
    }
    for (const entry of agents.values()) {
      if (
        entry.info.online &&
        (!targetPlatform || targetPlatform === 'any' || entry.info.platform === targetPlatform)
      ) {
        return entry;
      }
    }
    return null;
  };

  const dispatchToAgent = (
    command: string,
    args: Record<string, unknown>,
    targetPlatform: BridgePlatform | 'any' = 'windows',
    deviceId?: string
  ): { dispatched: boolean; message: string; targetName?: string } => {
    const target = findTargetAgent(targetPlatform, deviceId);
    if (!target || target.ws.readyState !== WebSocket.OPEN) {
      pushAudit(
        command,
        targetPlatform,
        'error',
        `No online ${targetPlatform} agent connected.`
      );
      broadcastState();
      return {
        dispatched: false,
        message: `No online ${targetPlatform} companion connected. Pair your device using code ${pairingCode}.`,
      };
    }

    const requestId = `req-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    target.ws.send(
      JSON.stringify({
        type: 'execute_command',
        requestId,
        command,
        args,
      })
    );
    pushAudit(command, target.info.platform, 'executed', `Sent to ${target.info.name}`);
    broadcastState();
    return {
      dispatched: true,
      message: `Dispatched ${command} to ${target.info.name}.`,
      targetName: target.info.name,
    };
  };

  // REST Endpoints
  app.get('/api/device/pairing', (_req: Request, res: Response) => {
    res.json(getPublicState());
  });

  app.post('/api/device/pairing/rotate', (_req: Request, res: Response) => {
    pairingCode = generatePairingCode();
    pushAudit('pairing_rotate', 'bridge', 'executed', 'Rotated pairing code');
    broadcastState();
    res.json(getPublicState());
  });

  app.post('/api/device/command', (req: Request, res: Response) => {
    const {
      command,
      args = {},
      targetPlatform = 'windows',
      deviceId,
      confirmed = false,
    } = (req.body || {}) as {
      command?: string;
      args?: Record<string, unknown>;
      targetPlatform?: BridgePlatform | 'any';
      deviceId?: string;
      confirmed?: boolean;
    };

    if (!command || typeof command !== 'string') {
      return res.status(400).json({ error: 'command is required.' });
    }

    const cleanCmd = command.trim();

    if (SENSITIVE_COMMANDS.has(cleanCmd) && !confirmed) {
      const confirmationId = `cfm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
      const record: PendingConfirmationRecord = {
        confirmationId,
        command: cleanCmd,
        args,
        targetPlatform,
        deviceId,
        reason: COMMAND_REASONS[cleanCmd] || `Requires explicit confirmation to run ${cleanCmd}.`,
        createdAt: new Date().toISOString(),
      };
      pendingConfirmations.set(confirmationId, record);
      pushAudit(cleanCmd, targetPlatform, 'pending_confirm', record.reason);
      broadcastState();
      broadcastToHuds({ type: 'confirmation_required', confirmation: record });
      return res.status(202).json({
        status: 'confirmation_required',
        confirmation: record,
      });
    }

    const result = dispatchToAgent(cleanCmd, args, targetPlatform, deviceId);
    res.json({
      status: result.dispatched ? 'dispatched' : 'agent_offline',
      ...result,
    });
  });

  app.post('/api/device/confirm', (req: Request, res: Response) => {
    const { confirmationId, approved } = (req.body || {}) as {
      confirmationId?: string;
      approved?: boolean;
    };
    if (!confirmationId || !pendingConfirmations.has(confirmationId)) {
      return res.status(404).json({ error: 'Confirmation request not found or expired.' });
    }
    const record = pendingConfirmations.get(confirmationId)!;
    pendingConfirmations.delete(confirmationId);

    if (!approved) {
      pushAudit(record.command, record.targetPlatform, 'rejected', 'User denied sensitive action');
      broadcastState();
      return res.json({ status: 'rejected', confirmationId });
    }

    const result = dispatchToAgent(
      record.command,
      record.args,
      record.targetPlatform,
      record.deviceId
    );
    res.json({ status: result.dispatched ? 'executed' : 'agent_offline', ...result });
  });

  app.post('/api/device/emergency-stop', (_req: Request, res: Response) => {
    pendingConfirmations.clear();
    for (const entry of agents.values()) {
      if (entry.ws.readyState === WebSocket.OPEN) {
        entry.ws.send(JSON.stringify({ type: 'emergency_stop' }));
      }
    }
    pushAudit('emergency_stop', 'all', 'emergency_stopped', 'Emergency Stop triggered by user');
    broadcastToHuds({ type: 'emergency_stop' });
    broadcastState();
    res.json({ ok: true, message: 'Emergency stop broadcast to all connected devices.' });
  });

  app.get('/api/device/windows-agent.py', (_req: Request, res: Response) => {
    const filePath = path.resolve(rootDir, 'agents', 'windows', 'nova_windows_agent.py');
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('# Windows agent file not found.');
    }
    res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nova_windows_agent.py"');
    res.sendFile(filePath);
  });

  // Home Assistant Proxy Endpoints
  app.post('/api/smarthome/states', async (req: Request, res: Response) => {
    const { url, token } = (req.body || {}) as { url?: string; token?: string };
    const parsed = url ? validateHomeAssistantUrl(url) : null;
    if (!parsed || !token?.trim()) {
      return res.status(400).json({ error: 'Valid Home Assistant URL and Long-Lived Token are required.' });
    }
    try {
      const target = new URL('/api/states', parsed).toString();
      const haRes = await fetch(target, {
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!haRes.ok) {
        return res.status(haRes.status).json({ error: `Home Assistant returned HTTP ${haRes.status}` });
      }
      const rawStates = (await haRes.json()) as Array<{
        entity_id: string;
        state: string;
        attributes?: Record<string, unknown>;
      }>;
      const supportedDomains = new Set(['light', 'switch', 'fan', 'climate', 'scene', 'lock', 'media_player']);
      const entities = rawStates
        .filter((e) => supportedDomains.has(e.entity_id.split('.')[0]))
        .slice(0, 60)
        .map((e) => ({
          entity_id: e.entity_id,
          state: e.state,
          domain: e.entity_id.split('.')[0],
          friendlyName: String(e.attributes?.friendly_name || e.entity_id),
          attributes: e.attributes || {},
        }));
      res.json({ entities });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach Home Assistant server.',
      });
    }
  });

  app.post('/api/smarthome/call-service', async (req: Request, res: Response) => {
    const { url, token, domain, service, entityId, data } = (req.body || {}) as {
      url?: string;
      token?: string;
      domain?: string;
      service?: string;
      entityId?: string;
      data?: Record<string, unknown>;
    };
    const parsed = url ? validateHomeAssistantUrl(url) : null;
    if (!parsed || !token?.trim() || !domain || !service) {
      return res.status(400).json({ error: 'url, token, domain, and service are required.' });
    }
    const cleanDomain = domain.replace(/[^a-z0-9_]/gi, '');
    const cleanService = service.replace(/[^a-z0-9_]/gi, '');
    try {
      const target = new URL(`/api/services/${cleanDomain}/${cleanService}`, parsed).toString();
      const haRes = await fetch(target, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(entityId ? { entity_id: entityId } : {}),
          ...(data || {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!haRes.ok) {
        return res.status(haRes.status).json({ error: `Home Assistant error ${haRes.status}` });
      }
      pushAudit(`smarthome:${cleanDomain}.${cleanService}`, 'smarthome', 'executed', entityId || cleanDomain);
      broadcastState();
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Smart Home service call failed.',
      });
    }
  });

  // WebSocket Device Bridge (/ws/device-bridge) + Dual Upgrade Router
  const bridgeWss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    const wsProtocol = request.headers['sec-websocket-protocol'];
    if (reqUrl.pathname === '/ws/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    } else if (reqUrl.pathname === '/ws/device-bridge') {
      bridgeWss.handleUpgrade(request, socket, head, (ws) => {
        bridgeWss.emit('connection', ws, request);
      });
    } else if (reqUrl.pathname === '/ws/browser' && browserWss) {
      browserWss.handleUpgrade(request, socket, head, (ws) => {
        browserWss.emit('connection', ws, request);
      });
    } else if (
      process.env.NODE_ENV !== 'production' &&
      (wsProtocol === 'vite-hmr' || wsProtocol === 'vite-ping')
    ) {
      // Let Vite middleware's WebSocket listener handle /@vite/client connections cleanly.
      return;
    } else {
      socket.destroy();
    }
  });

  bridgeWss.on('connection', (ws: WebSocket) => {
    let role: 'hud' | 'agent' | null = null;
    let boundDeviceId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'register_hud') {
          role = 'hud';
          hudSockets.add(ws);
          ws.send(JSON.stringify({ type: 'bridge_state', ...getPublicState() }));
          return;
        }

        if (type === 'register_agent') {
          const suppliedCode = String(msg.pairingCode || '').trim().toUpperCase();
          if (suppliedCode !== pairingCode) {
            ws.send(
              JSON.stringify({
                type: 'auth_error',
                error: 'Invalid or expired pairing code. Check Settings > Devices in Nova AI.',
              })
            );
            ws.close();
            return;
          }

          role = 'agent';
          const deviceId = String(
            msg.deviceId || `dev-${crypto.randomBytes(3).toString('hex')}`
          );
          boundDeviceId = deviceId;
          const platform = (['windows', 'android', 'mobile-pwa'].includes(String(msg.platform))
            ? String(msg.platform)
            : 'windows') as BridgePlatform;

          const info: BridgeDeviceRecord = {
            deviceId,
            name: String(msg.name || `${platform} Device`),
            platform,
            online: true,
            lastSeen: new Date().toISOString(),
            capabilities: Array.isArray(msg.capabilities)
              ? msg.capabilities.map((c) => String(c))
              : [],
            telemetry:
              msg.telemetry && typeof msg.telemetry === 'object'
                ? (msg.telemetry as Record<string, unknown>)
                : {},
          };

          agents.set(deviceId, { ws, info });
          ws.send(JSON.stringify({ type: 'registered', deviceId, pairingCode }));
          pushAudit('device_paired', platform, 'executed', `${info.name} connected`);
          broadcastState();
          return;
        }

        if (type === 'telemetry' && boundDeviceId && agents.has(boundDeviceId)) {
          const entry = agents.get(boundDeviceId)!;
          entry.info.lastSeen = new Date().toISOString();
          entry.info.telemetry = {
            ...entry.info.telemetry,
            ...((msg.telemetry as Record<string, unknown>) || {}),
          };
          broadcastState();
          return;
        }

        if (type === 'command_result') {
          const cmd = String(msg.command || 'device_command');
          const ok = Boolean(msg.ok);
          pushAudit(
            cmd,
            String(msg.platform || 'device'),
            ok ? 'executed' : 'error',
            String(msg.message || msg.error || (ok ? 'Completed' : 'Failed'))
          );
          broadcastToHuds({
            type: 'command_result',
            deviceId: boundDeviceId || msg.deviceId,
            command: cmd,
            ok,
            message: msg.message,
            result: msg.result,
            screenshotBase64: msg.screenshotBase64,
            error: msg.error,
          });
          broadcastState();
          return;
        }

        if (type === 'voice_relay') {
          const text = String(msg.text || '').trim();
          if (text) {
            pushAudit('voice_relay', 'mobile', 'executed', text.slice(0, 80));
            broadcastToHuds({
              type: 'voice_relay',
              deviceId: boundDeviceId || msg.deviceId,
              name: String(msg.name || 'Mobile Companion'),
              text,
            });
            broadcastState();
          }
          return;
        }

        if (type === 'notification_event') {
          broadcastToHuds({
            type: 'notification_event',
            deviceId: boundDeviceId,
            app: String(msg.app || 'Android'),
            title: String(msg.title || 'Notification'),
            text: String(msg.text || ''),
          });
          return;
        }

        if (type === 'emergency_stop') {
          pendingConfirmations.clear();
          for (const entry of agents.values()) {
            if (entry.ws.readyState === WebSocket.OPEN) {
              entry.ws.send(JSON.stringify({ type: 'emergency_stop' }));
            }
          }
          pushAudit('emergency_stop', 'agent', 'emergency_stopped', 'Emergency Esc triggered');
          broadcastToHuds({ type: 'emergency_stop' });
          broadcastState();
        }
      } catch {
        // ignore malformed bridge message
      }
    });

    ws.on('close', () => {
      if (role === 'hud') {
        hudSockets.delete(ws);
      }
      if (role === 'agent' && boundDeviceId && agents.has(boundDeviceId)) {
        const entry = agents.get(boundDeviceId)!;
        if (entry.ws === ws) {
          agents.delete(boundDeviceId);
          pushAudit('device_disconnected', entry.info.platform, 'executed', `${entry.info.name} disconnected`);
          broadcastState();
        }
      }
    });
  });
}
