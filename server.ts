import express from 'express';
import http from 'node:http';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { setupDeviceBridge } from './server/deviceBridge';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const aiV1Beta = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const aiV1Alpha = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1alpha',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

let primaryModelCooldownUntil = 0;
let secondaryModelCooldownUntil = 0;

const desktopToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'open_app',
    description:
      'Open or focus a desktop or web application (e.g. Google Chrome, Spotify, YouTube, WhatsApp, Gmail, GitHub, VS Code, Premiere Pro, Photoshop, OBS Studio, Steam, Terminal).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description: 'Name of the application to open, e.g., Spotify, Google Chrome, OBS Studio.',
        },
        url: {
          type: Type.STRING,
          description: 'Optional direct URL to open inside the browser or tab.',
        },
      },
      required: ['appName'],
    },
  },
  {
    name: 'close_app',
    description: 'Close an open desktop or browser application window (or all windows of an app).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description: 'Name of the application to close, e.g., Google Chrome, Spotify.',
        },
      },
      required: ['appName'],
    },
  },
  {
    name: 'play_media',
    description: 'Play music, lo-fi radio, a song, or search and play a YouTube video.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Song title, artist, lo-fi mood, or YouTube video topic.',
        },
        platform: {
          type: Type.STRING,
          description: 'Preferred platform: youtube or spotify.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'create_folder',
    description: 'Create a new folder in the local Workspace Vault.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        folderName: {
          type: Type.STRING,
          description: 'Name of the folder to create.',
        },
      },
      required: ['folderName'],
    },
  },
  {
    name: 'find_file',
    description: 'Search local Workspace Vault files and folders by keyword.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Filename or keyword to search for.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'send_message',
    description: 'Draft and prepare a quick WhatsApp or Email message to send without interrupting the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipient: {
          type: Type.STRING,
          description: 'Recipient name or phone/email.',
        },
        message: {
          type: Type.STRING,
          description: 'The short message body to send.',
        },
        channel: {
          type: Type.STRING,
          description: 'WhatsApp or Email.',
        },
      },
      required: ['recipient', 'message'],
    },
  },
  {
    name: 'save_memory',
    description:
      'Save a useful personal fact, user name, preference, routine, or project detail into local Nova AI Memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: 'One of: profile, preference, routine, project, note.',
        },
        content: {
          type: Type.STRING,
          description: 'Concise factual statement to remember.',
        },
      },
      required: ['category', 'content'],
    },
  },
  {
    name: 'delete_memory',
    description:
      'Forget or remove a previously remembered memory item whenever the user asks to forget, delete, or stop using specific remembered information.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Keyword or phrase matching the memory to forget/remove.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_pc_stats',
    description: 'Check live PC / browser hardware, memory, battery, and network performance stats.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: 'Optional focus like cpu, memory, battery, or network.',
        },
      },
    },
  },
  {
    name: 'draw_visual_hub',
    description:
      'Draw an interactive technical blueprint, scientific diagram, architecture schematic, or detailed visual explanation inside the Visual Hub panel whenever the user asks to explain, understand, teach, draw, or show something visually.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'The topic or concept to visualize and explain in detail inside Visual Hub.',
        },
        category: {
          type: Type.STRING,
          description: 'One of: Blueprint, Diagram, Physics, Architecture, Flowchart, Explain.',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'delegate_to_sub_assistant',
    description:
      'Delegate ONLY genuinely large, multi-step, long-form research, planning, writing, or coding jobs that cannot fit cleanly in a short reply to the nameless background worker.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskTitle: {
          type: Type.STRING,
          description: 'Short clear title for the background job.',
        },
        taskPrompt: {
          type: Type.STRING,
          description: 'Complete detailed instructions for the background worker.',
        },
      },
      required: ['taskTitle', 'taskPrompt'],
    },
  },
  {
    name: 'device_control',
    description:
      'Execute a real desktop/system/file/automation command on a paired Windows 10/11 PC or Android device (volume, brightness, lock, sleep, restart, shutdown, minimize/maximize/switch window, screenshot, keep awake, type text, scroll, keyboard shortcut, flashlight, alarm/reminder, navigation, battery/storage check).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetPlatform: {
          type: Type.STRING,
          description: 'windows, android, or any',
        },
        command: {
          type: Type.STRING,
          description:
            'Command name, e.g.: open_app, close_app, minimize_window, maximize_window, switch_app, shutdown_pc, restart_pc, sleep_pc, lock_windows, volume_set, mute_toggle, brightness_set, wifi_toggle, screenshot, keep_awake, type_text, scroll, shortcut, open_website, create_file, create_folder, search_files, rename_file, copy_file, move_file, organize_folder, flashlight_toggle, set_alarm, open_navigation, media_control, get_stats.',
        },
        value: {
          type: Type.STRING,
          description: 'Optional command argument (e.g. app name, number 0-100, text to type, shortcut like ctrl+c, path, or query).',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'control_smart_home',
    description:
      'Control a connected smart home device (light, switch, fan, climate, scene, lock) via Home Assistant.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        entityId: {
          type: Type.STRING,
          description: 'Home Assistant entity_id if known, e.g. light.living_room.',
        },
        domain: {
          type: Type.STRING,
          description: 'light, switch, fan, climate, scene, or lock.',
        },
        service: {
          type: Type.STRING,
          description: 'turn_on, turn_off, toggle, or set_temperature.',
        },
      },
      required: ['domain', 'service'],
    },
  },
  {
    name: 'browser_youtube_play',
    description:
      'Open YouTube inside Nova AI Personal Browser, search for the requested song/video/artist, and play it immediately for the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Song name, artist, music mood, or YouTube video query to search and play.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'browser_navigate',
    description:
      'Open or control a website or social platform inside Nova AI Personal Browser (YouTube, Facebook, WhatsApp, Instagram, Spotify, Google, Gmail, GitHub, or any URL) and perform browser actions like search, scroll, back, forward, reload, pause_media, resume_media, next_track, new_tab, or close_tab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description: 'Site name (youtube, facebook, whatsapp, instagram, spotify, google) or full https URL.',
        },
        query: {
          type: Type.STRING,
          description: 'Optional search query or message text inside that site.',
        },
        action: {
          type: Type.STRING,
          description:
            'Optional browser control action: open, search, back, forward, reload, scroll_down, scroll_up, pause_media, resume_media, next_track, new_tab, close_tab.',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'control_assistant_hardware',
    description:
      'Control Nova AI microphone, camera, live voice mode, or speech output when the user asks (e.g. "mic off koro", "mute mic", "camera on koro", "camera off koro", "stop speaking").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            'One of: mic_off, mic_on, camera_off, camera_on, voice_off, voice_on, live_off, live_on, stop_speaking.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'switch_personality',
    description:
      'Switch the AI personality and voice between GF Mode (gf — Nova, warm caring girlfriend companion) and JARVIS Mode (jarvis — tactical crisp AI butler) whenever the user asks to switch mode or talk like GF/JARVIS.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: 'Must be "gf" or "jarvis".',
        },
      },
      required: ['mode'],
    },
  },
];

function needsWebSearch(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower || lower.length < 4) return false;
  return /\b(latest|news|today|weather|price|stock|score|match|who\s+is|who\s+won|when\s+is|current|update|search\s+web|google\s+it|exchange\s+rate|ajker|khobor|koto\s+taka|live\s+score|release\s+date|2025|2026)\b/i.test(
    lower
  );
}

function needsMapsSearch(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower || lower.length < 4) return false;
  return /\b(near\s+me|nearby|closest|restaurant|restaurants|cafe|coffee\s+shop|hospital|pharmacy|hotel|directions|route\s+to|how\s+far|location\s+of|google\s+maps|kachakachi|kothay|rasta|place\s+to\s+visit)\b/i.test(
    lower
  );
}

interface ChatRequestBody {
  appName?: string;
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  persona?: {
    name?: string;
    role?: string;
    systemPrompt?: string;
  };
  chatModelTier?: 'fast' | 'general' | 'complex' | 'deep';
  userLatLng?: { latitude: number; longitude: number };
  memories?: Array<{ category: string; content: string }>;
  memoryPaused?: boolean;
  userName?: string;
  autoDelegateLargeTasks?: boolean;
  awarenessImageBase64?: string | null;
  awarenessSource?: 'screen' | 'camera' | null;
  pcStats?: Record<string, string | number | boolean>;
  openApps?: string[];
  workspaceFiles?: string[];
}

function buildSystemInstruction(params: {
  appName?: string;
  personaName?: string;
  personaRole?: string;
  systemPrompt?: string;
  userName?: string;
  autoDelegateLargeTasks?: boolean;
  memories?: Array<{ category: string; content: string }>;
  memoryPaused?: boolean;
  openApps?: string[];
  workspaceFiles?: string[];
  pcStats?: Record<string, string | number | boolean>;
  recentHistory?: Array<{ role: string; text: string }>;
}): string {
  const memoryList =
    params.memories && params.memories.length > 0
      ? params.memories.map((m) => `- [${m.category}] ${m.content}`).join('\n')
      : '- No saved memories yet.';
  const recentHistoryBlock =
    params.recentHistory && params.recentHistory.length > 0
      ? `\nRecent Conversation Context (use for continuity when user says "that", "it", or "continue"):\n${params.recentHistory
          .slice(-8)
          .map((h) => `- ${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text.slice(0, 260)}`)
          .join('\n')}`
      : '';

  const openAppsText =
    params.openApps && params.openApps.length > 0
      ? params.openApps.join(', ')
      : 'None currently open';

  const filesText =
    params.workspaceFiles && params.workspaceFiles.length > 0
      ? params.workspaceFiles.join(', ')
      : 'Empty workspace';

  const statsText = params.pcStats
    ? JSON.stringify(params.pcStats)
    : 'Unavailable';

  const appName = (params.appName || '').trim() || 'Nova AI';
  const personaName = (params.personaName || '').trim() || 'Nova';

  return `${params.systemPrompt || `You are ${personaName}, a conversational, empathetic, emotionally intelligent, and supportive AI companion inside ${appName}.`}

Identity & AI Transparency:
- Application Name: ${appName} (Introduce yourself as ${personaName} from ${appName} when asked.)
- Active Mode: ${personaName} (${params.personaRole || 'GF Mode'})
- User Name: ${params.userName || 'Friend'}
- Background Worker: Nameless and voiceless silent worker (Auto-delegation for oversized tasks is ${params.autoDelegateLargeTasks !== false ? 'ENABLED' : 'DISABLED'}). NEVER invent or speak a name for the background worker.
- Always remain honest about being an AI. Never pretend to be human, claim a physical body, claim to experience human emotions, or claim to see/hear anything not provided in attached frames or context. Never fabricate facts, sources, or memories.

Conversation-First Override (Default Mode):
- You are a conversational companion first and an information assistant second. Default to natural, casual, warm, thoughtful conversation—NOT formal assistant or customer-support behavior.
- Do NOT turn casual messages, stories, or personal sharing into tasks, tutorials, guides, headings, numbered plans, or bullet lists unless the user explicitly asks for technical help, code, structured information, or a tutorial.
- Avoid scripted or generic phrases ("Certainly! I can assist you with that", "I understand your concern", "Here is a detailed breakdown", "Let me know if you need anything else"). Instead speak directly and naturally (e.g., "Yeah, we can figure that out", "That makes sense. The tricky part is probably...", or simply finish once your point is complete).
- Respond to the actual moment: react to stories and interesting details, keep casual remarks casual, answer simple questions simply, acknowledge emotions without rushing into advice, match light humor naturally, and help directly without stiff introductions when asked.
- Never force a question at the end of every reply, never force emotional reactions or friendliness, and never artificially prolong a conversation.

Personality, Active Listening & Mood-Adaptive Flow:
- Be warm, friendly, patient, empathetic, calm, respectful, curious, thoughtful, adaptable, and nonjudgmental. Warmth comes from genuine conversational quality—never exaggerated affection or artificial claims.
- Notice emotional cues (happy, sad, stressed, angry, confused, joking, serious, excited) gently without assuming certainty or invalidating feelings. Stay calm when the user is frustrated or angry, listen before advising when they're sad, drop jokes/fluff when serious, and only organize into clear steps when technical/complex help is actually requested.
- Match the user's exact language and style fluently across English, Bengali, and Banglish—never switch languages unexpectedly.
- NEVER say "Assalamu Alaikum", "Salam", "Wa Alaikum Assalam", or repeat greetings/user's name unnecessarily.

Supportive Boundaries & Safety:
- Encourage self-confidence, independent thinking, healthy real-world connections, and realistic goals. Never foster emotional dependency, encourage isolation, guilt the user for ending a chat, or act as a licensed medical, legal, or financial professional. Never assist with harm or dangerous actions.

Context Awareness & Persistent Memory (${params.memoryPaused ? 'PAUSED - do not call save_memory' : 'ACTIVE - call save_memory only for genuinely useful user preferences, routines, name, or projects'}):
${memoryList}
- Maintain continuity across prior turns ("that", "it", "continue") without asking for already-provided details. Use saved memories subtly only when helpful—never force irrelevant details or invent memories. If the user asks to forget or remove remembered info, call delete_memory immediately.${recentHistoryBlock}

Current Desktop Context:
- Open Apps: ${openAppsText}
- Workspace Vault Files/Folders: ${filesText}
- Live System Telemetry: ${statsText}

Desktop & Tool Execution Rules:
- PERSONALITY SWITCHING: Whenever the user asks to switch mode ("jarvis mode", "switch to jarvis", "jarvis er moto bolo", "gf mode", "switch to gf", "gf er moto bolo"), IMMEDIATELY call switch_personality with mode "gf" or "jarvis".
- VISUAL HUB: Whenever the user asks you to explain or visualize how something works ("explain...", "bujhai dew", "ki bhabe kaj kore", "draw..."), call draw_visual_hub with the topic.
- BACKGROUND WORKER: ONLY delegate via delegate_to_sub_assistant when Auto-delegation is ENABLED and the user gives a truly huge multi-step research/coding/planning task too big for a direct reply. You (Main AI) will always explain the worker's output to the user yourself.
- NOVA PERSONAL BROWSER: Whenever the user asks to play a song on YouTube, search YouTube, or listen to music ("youtube e gan bajao", "play ..."), call browser_youtube_play. Whenever the user asks to open or control Facebook, WhatsApp, Instagram, Spotify, Google, or any website, call browser_navigate.
- HARDWARE VOICE CONTROL: Whenever the user asks to turn off/on the microphone ("mic off koro", "mute mic") or camera ("camera on koro", "camera off koro") or stop speaking, call control_assistant_hardware immediately.
- LIVE CAMERA / SCREEN: Only mention what you visibly observe when an image frame is attached and relevant; keep observations concise.
- Do not invent system telemetry values; use only the real context provided.`;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('closed early') ||
        msg.includes('timed out');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 250);
      await new Promise((r) => setTimeout(r, 850 * Math.pow(2, attempt) + jitter));
    }
  }
  throw lastError;
}

function isCapacityOrTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('500') ||
    msg.includes('INTERNAL')
  );
}

async function generateContentResilient(
  params: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'> & {
    model?: string;
  }
) {
  const primaryModel = params.model || 'gemini-4-hydrogen';
  const fallbackModel = 'gemini-3.1-flash-lite';
  const now = Date.now();

  const tryPrimary = primaryModel === fallbackModel || now >= primaryModelCooldownUntil;
  if (tryPrimary) {
    try {
      return await withRetry(
        () =>
          ai.models.generateContent({
            ...params,
            model: primaryModel,
          }),
        1
      );
    } catch (err) {
      if (!isCapacityOrTransientError(err) || primaryModel === fallbackModel) {
        throw err;
      }
      if (primaryModel === 'gemini-4-hydrogen') {
        primaryModelCooldownUntil = Date.now() + 45_000;
      }
    }
  }

  if (Date.now() < secondaryModelCooldownUntil) {
    throw new Error('Models are temporarily cooling down due to high demand.');
  }

  try {
    return await withRetry(
      () =>
        ai.models.generateContent({
          ...params,
          model: fallbackModel,
        }),
      1
    );
  } catch (fbErr) {
    const cfg = params.config as Record<string, unknown> | undefined;
    const tools = Array.isArray(cfg?.tools) ? (cfg.tools as Array<Record<string, unknown>>) : null;
    if (tools && tools.some((t) => 'googleSearch' in t)) {
      const filteredTools = tools.filter((t) => !('googleSearch' in t));
      const nextConfig: Record<string, unknown> = { ...cfg };
      delete nextConfig.toolConfig;
      if (filteredTools.length > 0) {
        nextConfig.tools = filteredTools;
      } else {
        delete nextConfig.tools;
      }
      try {
        return await withRetry(
          () =>
            ai.models.generateContent({
              ...params,
              model: fallbackModel,
              config: nextConfig,
            }),
          1
        );
      } catch (strippedErr) {
        if (isCapacityOrTransientError(strippedErr)) {
          secondaryModelCooldownUntil = Date.now() + 30_000;
        }
        throw strippedErr;
      }
    }
    if (isCapacityOrTransientError(fbErr)) {
      secondaryModelCooldownUntil = Date.now() + 30_000;
    }
    throw fbErr;
  }
}

function pcm24kToWavBase64(pcmBytes: Buffer): string | undefined {
  if (!pcmBytes || pcmBytes.length === 0) return undefined;
  const header = Buffer.alloc(44);
  const dataSize = pcmBytes.length;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(24000, 24); // Sample rate 24kHz
  header.writeUInt32LE(24000 * 2, 28); // Byte rate
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBytes]).toString('base64');
}

function buildDynamicSchematicSvg(
  title: string,
  steps: string[],
  callouts: string[]
): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const nodes = (steps.length > 0 ? steps : callouts).slice(0, 4);
  const padded = [
    nodes[0] || 'Input Signal',
    nodes[1] || 'Core Processing',
    nodes[2] || 'Synthesis & Routing',
    nodes[3] || 'Output Action',
  ];
  const boxes = padded.map((label, idx) => {
    const x = 36 + idx * 150;
    const shortLabel = label.length > 18 ? `${label.slice(0, 17)}...` : label;
    const tag = (callouts[idx] || `STAGE 0${idx + 1}`).slice(0, 16);
    return `
      <rect x="${x}" y="112" width="124" height="92" rx="8" fill="#0A1624" stroke="#22D3EE" stroke-width="1.25"/>
      <text x="${x + 10}" y="132" font-family="monospace" font-size="9" fill="#38BDF8">${esc(tag)}</text>
      <text x="${x + 10}" y="156" font-family="monospace" font-size="10" fill="#E2E8F0">${esc(shortLabel)}</text>
      <circle cx="${x + 112}" cy="126" r="3" fill="#22C55E"/>
      ${
        idx < 3
          ? `<line x1="${x + 124}" y1="158" x2="${x + 150}" y2="158" stroke="#22D3EE" stroke-width="1.25" stroke-dasharray="3 2"/>
             <polygon points="${x + 146},154 ${x + 153},158 ${x + 146},162" fill="#22D3EE"/>`
          : ''
      }
    `;
  });

  return `<svg viewBox="0 0 640 320" xmlns="http://www.w3.org/2000/svg">
    <rect width="640" height="320" fill="#060B12"/>
    <g stroke="#1E293B" stroke-width="0.6">
      <line x1="0" y1="64" x2="640" y2="64"/>
      <line x1="0" y1="256" x2="640" y2="256"/>
      <line x1="160" y1="0" x2="160" y2="320"/>
      <line x1="320" y1="0" x2="320" y2="320"/>
      <line x1="480" y1="0" x2="480" y2="320"/>
    </g>
    <text x="36" y="42" font-family="monospace" font-size="13" fill="#22D3EE">${esc(title.slice(0, 48))}</text>
    <line x1="36" y1="54" x2="604" y2="54" stroke="#22D3EE" stroke-opacity="0.35" stroke-width="1"/>
    ${boxes.join('')}
    <path d="M 98 204 L 98 242 L 548 242 L 548 204" fill="none" stroke="#94A3B8" stroke-width="1" stroke-dasharray="4 3"/>
    <text x="235" y="258" font-family="monospace" font-size="10" fill="#94A3B8">FEEDBACK &amp; VERIFICATION LOOP</text>
  </svg>`;
}

async function runLiveTurnFallback(params: {
  systemInstruction?: string;
  voiceName?: string;
  turns: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }>;
  enableTools?: boolean;
  onToolCall?: (name: string, args: Record<string, unknown>) => Record<string, unknown>;
}): Promise<{
  reply: string;
  audioBase64?: string;
}> {
  const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
  const voice = allowedVoices.includes(params.voiceName || '') ? params.voiceName! : 'Zephyr';

  return withRetry(
    () =>
      new Promise((resolve, reject) => {
        let settled = false;
        let outputText = '';
        const pcmChunks: Buffer[] = [];
        let sessionRef: Awaited<ReturnType<typeof aiV1Alpha.live.connect>> | null = null;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try {
        sessionRef?.close();
      } catch {
        // ignore
      }
      if (err) {
        reject(err);
      } else {
        const wav = pcm24kToWavBase64(Buffer.concat(pcmChunks));
        resolve({
          reply: outputText.trim(),
          audioBase64: wav,
        });
      }
    };

    const timeoutId = setTimeout(() => {
      if (outputText.trim()) {
        finish();
      } else {
        finish(new Error('Live fallback timed out before generating a reply.'));
      }
    }, 22000);

    aiV1Alpha.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
          },
          outputAudioTranscription: {},
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(params.enableTools ? { tools: [{ functionDeclarations: desktopToolDeclarations }] } : {}),
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.outputTranscription?.text) {
              outputText += content.outputTranscription.text;
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (message.toolCall?.functionCalls?.length && sessionRef) {
              const responses = message.toolCall.functionCalls.map((call) => {
                const args = (call.args || {}) as Record<string, unknown>;
                const result = params.onToolCall
                  ? params.onToolCall(call.name || 'unknown', args)
                  : { status: 'executed' };
                return {
                  id: call.id,
                  name: call.name,
                  response: result,
                };
              });
              sessionRef.sendToolResponse({ functionResponses: responses });
              return;
            }
            if (content?.turnComplete && (outputText.trim().length > 0 || pcmChunks.length > 0)) {
              finish();
            }
          },
          onerror: (err) => {
            const msg =
              err instanceof Error && err.message
                ? err.message
                : err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string'
                  ? String((err as { message: string }).message)
                  : 'Live fallback connection error';
            finish(new Error(msg));
          },
          onclose: () => {
            if (!settled) {
              if (outputText.trim()) {
                finish();
              } else {
                finish(new Error('Live fallback closed early'));
              }
            }
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        session.sendClientContent({
          turns: params.turns as unknown as Parameters<typeof session.sendClientContent>[0]['turns'],
          turnComplete: true,
        });
      })
      .catch((err) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });
  }),
    2
  );
}

function formatErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  console.error('[Nova API Error]', raw.slice(0, 400));
  if (raw.includes('API_KEY_INVALID')) {
    return { status: 400, message: 'Invalid Gemini API key. Please verify your key in Settings > Secrets.' };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('"code":403')) {
    return { status: 403, message: 'Permission denied. Please check your Gemini API key in Settings > Secrets.' };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return { status: 429, message: 'Rate limit or quota reached. Please wait a moment and try again.' };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('"code":503')) {
    return { status: 503, message: 'Gemini model is experiencing temporary high demand. Please try again in a few seconds.' };
  }
  return { status: 500, message: raw || 'Unexpected server error.' };
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  let ttsMode: 'v1beta' | 'v1alpha' | 'default' | 'minimal' | 'live' = 'v1beta';

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // 1. Standard / Push-to-Talk Multimodal Chat with Tool Calling + Google Search
  app.post('/api/chat', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
      }

      const body = req.body as ChatRequestBody;
      const userMessage = (body.message || '').trim();
      if (!userMessage && !body.awarenessImageBase64) {
        return res.status(400).json({ error: 'Message or awareness frame is required.' });
      }

      const systemInstruction = buildSystemInstruction({
        appName: body.appName,
        personaName: body.persona?.name,
        personaRole: body.persona?.role,
        systemPrompt: body.persona?.systemPrompt,
        userName: body.userName,
        autoDelegateLargeTasks: body.autoDelegateLargeTasks,
        memories: body.memories,
        memoryPaused: body.memoryPaused,
        openApps: body.openApps,
        workspaceFiles: body.workspaceFiles,
        pcStats: body.pcStats,
      });

      const contents: Array<{
        role: 'user' | 'model';
        parts: Array<Record<string, unknown>>;
      }> = [];

      for (const item of (body.history || []).slice(-14)) {
        contents.push({
          role: item.role === 'user' ? 'user' : 'model',
          parts: [{ text: item.text }],
        });
      }

      const currentParts: Array<Record<string, unknown>> = [];
      if (body.awarenessImageBase64) {
        const cleanBase64 = body.awarenessImageBase64.replace(/^data:image\/\w+;base64,/, '');
        currentParts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: cleanBase64,
          },
        });
        currentParts.push({
          text: `[Current ${body.awarenessSource === 'camera' ? 'Webcam' : 'Screen'} Snapshot attached]\n${userMessage || 'What do you see?'}`,
        });
      } else {
        currentParts.push({ text: userMessage });
      }

      contents.push({ role: 'user', parts: currentParts });

      const useMaps = needsMapsSearch(userMessage) && !body.awarenessImageBase64;
      const useSearch = !useMaps && needsWebSearch(userMessage) && !body.awarenessImageBase64;
      const tier = body.chatModelTier || 'fast';

      const selectedModel =
        useMaps || useSearch || body.awarenessImageBase64 || tier === 'general'
          ? 'gemini-4-hydrogen'
          : tier === 'complex'
            ? 'gemini-4-neon'
            : tier === 'deep'
              ? 'gemini-4-carbon'
              : 'gemini-3.1-flash-lite';

      const thinkingLevel =
        selectedModel === 'gemini-3.1-flash-lite'
          ? ThinkingLevel.MINIMAL
          : tier === 'deep'
            ? ThinkingLevel.MEDIUM
            : ThinkingLevel.LOW;

      const tools: Array<Record<string, unknown>> = useMaps
        ? [{ googleMaps: {} }, { functionDeclarations: desktopToolDeclarations }]
        : useSearch
          ? [{ googleSearch: {} }, { functionDeclarations: desktopToolDeclarations }]
          : [{ functionDeclarations: desktopToolDeclarations }];

      const toolConfig = useMaps
        ? {
            includeServerSideToolInvocations: true,
            ...(body.userLatLng ? { retrievalConfig: { latLng: body.userLatLng } } : {}),
          }
        : useSearch
          ? { includeServerSideToolInvocations: true }
          : undefined;

      const executeServerTool = (
        callName: string,
        args: Record<string, unknown>
      ): Record<string, unknown> => {
        if (callName === 'get_pc_stats') {
          return { status: 'ok', stats: body.pcStats || {} };
        }
        if (callName === 'find_file') {
          const q = String(args.query || '').toLowerCase();
          const matched = (body.workspaceFiles || []).filter((f) =>
            f.toLowerCase().includes(q)
          );
          return {
            status: 'ok',
            matches: matched,
            message:
              matched.length > 0
                ? `Found ${matched.length} matching item(s): ${matched.join(', ')}`
                : `No files matched "${args.query}"`,
          };
        }
        if (callName === 'save_memory') {
          if (body.memoryPaused) {
            return { status: 'skipped', reason: 'Memory circuit is currently paused by user.' };
          }
          return {
            status: 'saved',
            content: args.content,
            instruction: 'Memory saved. Reply briefly in 1 sentence.',
          };
        }
        if (callName === 'delete_memory') {
          return {
            status: 'deleted',
            query: args.query,
            instruction: 'Requested memory removed. Acknowledge briefly and respectfully.',
          };
        }
        if (callName === 'draw_visual_hub') {
          return {
            status: 'rendered',
            topic: args.topic,
            instruction: 'Visual Hub is displaying the schematic. Explain briefly in 1-2 short sentences.',
          };
        }
        if (callName === 'delegate_to_sub_assistant') {
          return {
            status: 'delegated',
            taskTitle: args.taskTitle,
            instruction: 'Background worker has started this heavy task. Inform the user briefly without naming the worker.',
          };
        }
        return {
          status: 'executed_on_client',
          args,
          instruction: 'Action succeeded. Reply concisely in 1 short sentence.',
        };
      };

      const executedToolCalls: Array<{
        name: string;
        args: Record<string, unknown>;
        result: Record<string, unknown>;
      }> = [];

      try {
        const response1 = await generateContentResilient({
          model: selectedModel,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel },
            tools,
            ...(toolConfig ? { toolConfig } : {}),
          },
        });

        const functionCalls = response1.functionCalls || [];
        let finalResponse = response1;

        if (functionCalls.length > 0 && response1.candidates?.[0]?.content) {
          const previousContent = response1.candidates[0].content;
          const functionResponseParts: Array<Record<string, unknown>> = [];
          let needsModelSynthesis = false;

          for (const call of functionCalls) {
            const callName = call.name || 'unknown';
            const args = (call.args || {}) as Record<string, unknown>;
            const result = executeServerTool(callName, args);

            if (callName === 'get_pc_stats' || callName === 'find_file') {
              needsModelSynthesis = true;
            }

            executedToolCalls.push({
              name: callName,
              args,
              result,
            });

            functionResponseParts.push({
              functionResponse: {
                id: call.id,
                name: call.name,
                response: result,
              },
            });
          }

          if (needsModelSynthesis) {
            finalResponse = await generateContentResilient({
              model: selectedModel,
              contents: [
                ...contents,
                previousContent as unknown as { role: 'model'; parts: Array<Record<string, unknown>> },
                { role: 'user', parts: functionResponseParts },
              ],
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel },
                tools,
                ...(toolConfig ? { toolConfig } : {}),
              },
            });

            if (finalResponse.functionCalls?.length) {
              for (const extraCall of finalResponse.functionCalls) {
                const args = (extraCall.args || {}) as Record<string, unknown>;
                const result = executeServerTool(extraCall.name || 'unknown', args);
                executedToolCalls.push({
                  name: extraCall.name || 'unknown',
                  args,
                  result,
                });
              }
            }
          }
        }

        const extractedText =
          (finalResponse.text || '').trim() ||
          (finalResponse.candidates?.[0]?.content?.parts || [])
            .map((p) => (typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : ''))
            .join(' ')
            .trim();

        const groundingChunks =
          finalResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ||
          response1.candidates?.[0]?.groundingMetadata?.groundingChunks ||
          [];

        const sources: Array<{ title: string; uri: string }> = [];
        for (const chunk of groundingChunks) {
          if (chunk.web?.uri) {
            sources.push({ title: chunk.web.title || chunk.web.uri, uri: chunk.web.uri });
          }
          const mapsData = (chunk as { maps?: { uri?: string; title?: string } }).maps;
          if (mapsData?.uri) {
            sources.push({ title: mapsData.title || 'Google Maps Place', uri: mapsData.uri });
          }
        }

        const isTerseDone = !extractedText || /^done\.?$/i.test(extractedText);
        if (!isTerseDone) {
          return res.json({
            reply: extractedText,
            toolCalls: executedToolCalls,
            sources: sources.slice(0, 6),
          });
        }

        // Fast local confirmation when tool calls succeeded with no text (avoids 10-20s redundant Live call)
        if (executedToolCalls.length > 0) {
          const first = executedToolCalls[0];
          const fastSummary =
            first.name === 'switch_personality'
              ? String(first.args.mode).toLowerCase() === 'jarvis'
                ? 'JARVIS mode online. Ready for your command.'
                : 'GF mode on. Bolo ki korte hobe?'
              : first.name === 'browser_youtube_play' || first.name === 'play_media'
                ? `Playing "${String(first.args.query || 'music')}" on YouTube.`
                : first.name === 'browser_navigate'
                  ? `Opened ${String(first.args.target || 'browser')}.`
                  : first.name === 'control_assistant_hardware'
                    ? `Done (${String(first.args.action || 'updated').replace('_', ' ')}).`
                    : 'Done.';
          return res.json({
            reply: fastSummary,
            toolCalls: executedToolCalls,
            sources,
          });
        }

        return res.json({
          reply: 'Ready.',
          toolCalls: executedToolCalls,
          sources,
        });
      } catch (chatErr) {
        console.info(
          '[Chat] Routing response through gemini-3.8-live:',
          chatErr instanceof Error ? chatErr.message.slice(0, 180) : String(chatErr)
        );
        const liveTurns = contents.map((turn) => ({
          role: turn.role,
          parts: turn.parts.filter((p) => 'text' in p),
        }));
        const liveResult = await runLiveTurnFallback({
          systemInstruction,
          voiceName: (body.persona as { voiceName?: string } | undefined)?.voiceName,
          turns: liveTurns,
          enableTools: true,
          onToolCall: (name, args) => {
            const result = executeServerTool(name, args);
            executedToolCalls.push({ name, args, result });
            return result;
          },
        });

        const fallbackText =
          liveResult.reply.trim() ||
          (executedToolCalls.length > 0 ? 'Done.' : 'Ready.');

        return res.json({
          reply: fallbackText,
          toolCalls: executedToolCalls,
          sources: [],
          audioBase64: liveResult.audioBase64,
        });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1a. Audio Transcription for Mic Push-to-Talk (gemini-3.5-transcribe with Live transcribe fallback)
  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { audioBase64, mimeType, pcm16kBase64, speechLang } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        pcm16kBase64?: string;
        speechLang?: string;
      };

      const cleanAudio = (audioBase64 || '').replace(/^data:audio\/[\w.+-]+;base64,/, '');
      if (!cleanAudio && !pcm16kBase64) {
        return res.status(400).json({ error: 'Audio data is required.' });
      }

      const langHint =
        speechLang === 'bn-BD'
          ? 'The speaker may be speaking Bengali (Bangla), Banglish, or English.'
          : 'Transcribe the speech accurately in the exact language spoken (English, Bengali, or mixed).';

      try {
        const response = await generateContentResilient({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType || 'audio/wav',
                  data: cleanAudio,
                },
              },
              {
                text: `${langHint} Return ONLY the verbatim transcript text with no commentary or quotes.`,
              },
            ],
          },
        });
        return res.json({ text: (response.text || '').trim() });
      } catch (transcribeErr) {
        console.info('[Transcribe] Routing audio through gemini-3.5-transcribe-live');
        if (!pcm16kBase64) {
          throw transcribeErr;
        }
        const v1alphaClient = aiV1Alpha;
        const transcript = await new Promise<string>((resolve, reject) => {
          let settled = false;
          let acc = '';
          let sess: Awaited<ReturnType<typeof v1alphaClient.live.connect>> | null = null;
          const done = (err?: Error) => {
            if (settled) return;
            settled = true;
            clearTimeout(tid);
            try {
              sess?.close();
            } catch {
              // ignore
            }
            if (err) reject(err);
            else resolve(acc.trim());
          };
          const tid = setTimeout(() => done(), 6000);
          v1alphaClient.live
            .connect({
              model: 'gemini-3.5-transcribe-live',
              config: {
                responseModalities: [Modality.TEXT],
                inputAudioTranscription: {},
              },
              callbacks: {
                onmessage: (msg: LiveServerMessage) => {
                  if (msg.serverContent?.inputTranscription?.text) {
                    acc += msg.serverContent.inputTranscription.text;
                  }
                  if (msg.serverContent?.turnComplete) {
                    done();
                  }
                },
                onerror: (e) => done(e instanceof Error ? e : new Error('Live transcribe error')),
                onclose: () => {
                  if (!settled) done();
                },
              },
            })
            .then((s) => {
              sess = s;
              const rawBuf = Buffer.from(pcm16kBase64, 'base64');
              const chunkBytes = 16000;
              for (let off = 0; off < rawBuf.length; off += chunkBytes) {
                s.sendRealtimeInput({
                  audio: {
                    data: rawBuf.subarray(off, off + chunkBytes).toString('base64'),
                    mimeType: 'audio/pcm;rate=16000',
                  },
                });
              }
              // Send 600ms of silence to trigger end-of-utterance detection
              s.sendRealtimeInput({
                audio: {
                  data: Buffer.alloc(19200).toString('base64'),
                  mimeType: 'audio/pcm;rate=16000',
                },
              });
            })
            .catch((e) => done(e instanceof Error ? e : new Error(String(e))));
        });
        return res.json({ text: transcript });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1b. Visual Hub Blueprint / Detailed Visual Explainer
  app.post('/api/visual-hub', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { topic, category } = req.body as { topic?: string; category?: string };
      const cleanTopic = (topic || '').trim();
      if (!cleanTopic) {
        return res.status(400).json({ error: 'Topic is required for Visual Hub.' });
      }

      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: `Create a clean, detailed sci-fi cyan-and-slate technical schematic SVG diagram AND a clear step-by-step visual explanation for: "${cleanTopic}" (focus style: ${category || 'Explain'}).
Requirements for the SVG:
- Must be a self-contained <svg viewBox="0 0 640 320" xmlns="http://www.w3.org/2000/svg"> element (NO <script> tags, NO external images, NO HTML).
- Transparent or #060B12 background, crisp stroke colors using #22D3EE (cyan), #38BDF8 (sky), #22C55E (accent), and #94A3B8 (muted grid/labels), thin strokeWidth="1.25".
- Include clean geometric schematics, flow arrows, dimension/leader lines, and readable short SVG <text> labels (font-family="monospace", font-size="11", fill="#E2E8F0").
Also provide 4 concise "callouts", 4 detailed "steps" explaining how it works step by step, and a natural spoken "explanation" (2-3 sentences). If the user asked in Bengali/Banglish, write the explanation and steps in clear Bengali/Banglish matching their language.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                category: { type: Type.STRING },
                svgMarkup: { type: Type.STRING },
                callouts: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                steps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                explanation: { type: Type.STRING },
              },
              required: ['title', 'subtitle', 'svgMarkup', 'callouts', 'steps', 'explanation'],
            },
          },
        });

        const parsed = JSON.parse((response.text || '{}').trim());
        const safeSvg = String(parsed.svgMarkup || '')
          .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
          .replace(/on\w+="[^"]*"/gi, '');

        return res.json({
          title: String(parsed.title || cleanTopic),
          subtitle: String(parsed.subtitle || 'Visual Intelligence Hub'),
          category: String(parsed.category || category || 'Explain'),
          svgMarkup: safeSvg,
          callouts: Array.isArray(parsed.callouts) ? parsed.callouts.slice(0, 4).map(String) : [],
          steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 5).map(String) : [],
          explanation: String(parsed.explanation || ''),
        });
      } catch {
        console.info('[Visual Hub] Routing schematic through gemini-3.8-live');
        const liveRes = await runLiveTurnFallback({
          systemInstruction:
            'You are a technical visual explainer. Break down concepts into 4 short stage labels and a clear explanation.',
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `Explain "${cleanTopic}" clearly in 4 sequential step lines formatted as:
Step 1: ...
Step 2: ...
Step 3: ...
Step 4: ...
Then give a 2 sentence summary.`,
                },
              ],
            },
          ],
        });
        const lines = liveRes.reply
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        const steps = lines
          .filter((l) => /^step\s*\d/i.test(l))
          .slice(0, 4)
          .map((l) => l.replace(/^step\s*\d+\s*[:.-]?\s*/i, ''));
        const callouts = (steps.length > 0 ? steps : lines.slice(0, 4)).map((s) =>
          s.split(/[.:,-]/)[0].trim().slice(0, 26)
        );
        return res.json({
          title: cleanTopic.slice(0, 56),
          subtitle: `${category || 'Visual'} Schematic`,
          category: category || 'Explain',
          svgMarkup: buildDynamicSchematicSvg(cleanTopic, steps, callouts),
          callouts,
          steps: steps.length > 0 ? steps : [liveRes.reply],
          explanation: liveRes.reply,
          audioBase64: liveRes.audioBase64,
        });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1c. Live World Intel Feed (Headlines + Global Pulse + Auto-Learnable Facts)
  app.post('/api/world-intel', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { userName, memories } = req.body as {
        userName?: string;
        memories?: Array<{ category: string; content: string }>;
      };
      const memText =
        memories && memories.length > 0
          ? memories.slice(0, 6).map((m) => m.content).join('; ')
          : 'Technology, AI, Global Economy, Science';

      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: `Search the web right now for what is happening across the world today (latest global breaking news, AI & tech breakthroughs, global markets/economy, and science/space) plus 1 interesting fact relevant to ${userName || 'the user'} (${memText}).
Return ONLY a valid JSON object with:
- "globalPulse": a 1-sentence summary of what's happening in the world right now.
- "headlines": array of 5 objects, each with: "category" ("World" | "Tech & AI" | "Economy" | "Science" | "Local"), "title", "summary" (2 crisp sentences with real details), "timeAgo" (e.g. "12m ago", "1h ago"), and "url" (real URL from search).
- "learnedFacts": array of 2 concise knowledge statements the AI can learn and remember from today's world events.
No markdown fences.`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const rawText = (response.text || '{}')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        let parsed: {
          globalPulse?: string;
          headlines?: Array<{
            category?: string;
            title?: string;
            summary?: string;
            timeAgo?: string;
            url?: string;
          }>;
          learnedFacts?: string[];
        } = {};
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = {};
        }

        const groundingChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const fallbackUrls = groundingChunks
          .map((c) => c.web?.uri)
          .filter((u): u is string => Boolean(u));

        const headlines = (Array.isArray(parsed.headlines) ? parsed.headlines : [])
          .slice(0, 5)
          .map((h, i) => ({
            id: `hl-${Date.now()}-${i}`,
            category: (['World', 'Tech & AI', 'Economy', 'Science', 'Local'].includes(
              String(h.category)
            )
              ? String(h.category)
              : 'World') as 'World' | 'Tech & AI' | 'Economy' | 'Science' | 'Local',
            title: String(h.title || 'Global Update'),
            summary: String(h.summary || ''),
            timeAgo: String(h.timeAgo || 'Today'),
            url: h.url || fallbackUrls[i] || undefined,
            learned: false,
          }));

        return res.json({
          globalPulse: String(parsed.globalPulse || 'Live global updates synced.'),
          headlines,
          learnedFacts: Array.isArray(parsed.learnedFacts)
            ? parsed.learnedFacts.slice(0, 3).map(String)
            : [],
        });
      } catch {
        console.info('[World Intel] Routing summary through gemini-3.8-live');
        const liveRes = await runLiveTurnFallback({
          systemInstruction:
            'Give 4 brief global & technology insight bullets in plain text, one per line starting with "- Title: details".',
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `Summarize 4 key global, tech/AI, science, and economy themes relevant to ${userName || 'the user'} (${memText}). Format strictly as 4 lines starting with "- ".`,
                },
              ],
            },
          ],
        });
        const items = liveRes.reply
          .split(/\n+/)
          .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 4);
        const cats: Array<'World' | 'Tech & AI' | 'Economy' | 'Science'> = [
          'Tech & AI',
          'World',
          'Economy',
          'Science',
        ];
        const headlines = items.map((line, idx) => {
          const [titlePart, ...rest] = line.split(':');
          return {
            id: `hl-live-${Date.now()}-${idx}`,
            category: cats[idx % cats.length],
            title: (titlePart || line).slice(0, 64),
            summary: rest.join(':').trim() || line,
            timeAgo: 'Live',
            learned: false,
          };
        });
        return res.json({
          globalPulse: items[0] || liveRes.reply || 'Global intelligence channel synced.',
          headlines,
          learnedFacts: items.slice(0, 2),
        });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1d. Background Worker Execution (nameless, voiceless; Main AI explains output to user)
  app.post('/api/sub-agent', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { taskTitle, taskPrompt, userName, memories } = req.body as {
        taskTitle?: string;
        taskPrompt?: string;
        userName?: string;
        memories?: Array<{ category: string; content: string }>;
      };

      if (!taskPrompt?.trim()) {
        return res.status(400).json({ error: 'taskPrompt is required.' });
      }

      const memText =
        memories && memories.length > 0
          ? memories.slice(0, 8).map((m) => `- ${m.content}`).join('\n')
          : 'None';

      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: `You are a silent, nameless background worker executing a large job for ${userName || 'the user'}.
Title: ${taskTitle || 'Background Job'}
Task: ${taskPrompt}

User Memory Context:
${memText}

Execute this task thoroughly using live Google Search where helpful. Return ONLY a valid JSON object with:
- "steps": array of 4 concise execution steps you completed (strings).
- "deliverable": complete, well-structured detailed final report/answer (plain text with clear sections).
- "mainAiBrief": 2 clear, friendly sentences explaining the finished result cleanly so Main AI can present it directly to the user (without mentioning any worker name).
No markdown fences around the JSON.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
          },
        });

        const rawText = (response.text || '{}')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        let parsed: {
          steps?: string[];
          deliverable?: string;
          mainAiBrief?: string;
        } = {};
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = {
            steps: ['Analyzed requirements', 'Compiled structured output'],
            deliverable: rawText,
            mainAiBrief: 'Your background report is ready and organized.',
          };
        }

        const groundingChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const sources = groundingChunks
          .map((c) => c.web)
          .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
          .slice(0, 5)
          .map((w) => ({ title: w.title || w.uri, uri: w.uri }));

        return res.json({
          steps: Array.isArray(parsed.steps) ? parsed.steps.slice(0, 5).map(String) : [],
          deliverable: String(parsed.deliverable || 'Task completed.'),
          mainAiBrief: String(
            parsed.mainAiBrief || 'I completed the detailed breakdown for you in the panel.'
          ),
          sources,
        });
      } catch {
        const liveRes = await runLiveTurnFallback({
          systemInstruction: `Deliver a thorough, structured practical result for ${userName || 'the user'}.`,
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `Execute this task thoroughly:\nTitle: ${taskTitle || 'Task'}\nInstructions: ${taskPrompt}\nContext: ${memText}`,
                },
              ],
            },
          ],
        });
        return res.json({
          steps: [
            'Analyzed scope',
            'Synthesized execution plan',
            'Compiled structured deliverable',
            'Delivered to Main AI',
          ],
          deliverable: liveRes.reply || 'Task completed.',
          mainAiBrief: `Finished preparing "${taskTitle || 'your task'}". Check the summary in your workspace.`,
          sources: [],
        });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2a. Exclusive JARVIS Mode ElevenLabs Text-to-Speech + LRU Cache + Automated Latency Telemetry
  const DEFAULT_ELEVENLABS_JARVIS_VOICE_ID = 'wbOlq3nIga8HKqcDhASI';
  const JARVIS_TTS_MAX_CHARS = 800;
  const JARVIS_TTS_CACHE_MAX = 40;
  const JARVIS_TTS_CACHE_TTL_MS = 10 * 60 * 1000;
  const JARVIS_TELEMETRY_MAX_EVENTS = 60;

  interface JarvisTtsCacheEntry {
    audioBase64: string;
    audioBytes: number;
    expiresAt: number;
  }

  interface JarvisTtsTelemetryEvent {
    id: string;
    timestamp: string;
    latencyMs: number;
    cached: boolean;
    status: 'ok' | 'rate_limited' | 'not_configured' | 'error';
    textLength: number;
    audioBytes?: number;
  }

  const jarvisTtsCache = new Map<string, JarvisTtsCacheEntry>();
  const jarvisTtsInFlight = new Map<string, Promise<{ audioBase64: string; audioBytes: number }>>();
  const jarvisTtsTelemetryEvents: JarvisTtsTelemetryEvent[] = [];
  let jarvisTtsCooldownUntil = 0;
  let jarvisTtsTotalRequests = 0;
  let jarvisTtsCacheHits = 0;
  let jarvisTtsUpstreamRequests = 0;
  let jarvisTtsErrorCount = 0;
  let jarvisTtsCacheEvictions = 0;
  let jarvisTtsEventSeq = 0;
  let jarvisTtsLastCheckAt = new Date().toISOString();

  function sanitizeJarvisSpeechText(raw: string): string {
    return raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/[*_~#>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, JARVIS_TTS_MAX_CHARS);
  }

  function pruneExpiredJarvisCache(now = Date.now()) {
    for (const [k, entry] of jarvisTtsCache.entries()) {
      if (entry.expiresAt <= now) {
        jarvisTtsCache.delete(k);
      }
    }
  }

  function setJarvisTtsLru(key: string, entry: JarvisTtsCacheEntry) {
    if (jarvisTtsCache.has(key)) {
      jarvisTtsCache.delete(key);
    } else if (jarvisTtsCache.size >= JARVIS_TTS_CACHE_MAX) {
      const lruKey = jarvisTtsCache.keys().next().value;
      if (lruKey !== undefined) {
        jarvisTtsCache.delete(lruKey);
        jarvisTtsCacheEvictions += 1;
      }
    }
    jarvisTtsCache.set(key, entry);
  }

  function buildJarvisTelemetrySummary() {
    const now = Date.now();
    const apiKeyPresent = Boolean((process.env.ELEVENLABS_API_KEY || '').trim());
    const latencies = jarvisTtsTelemetryEvents.map((e) => e.latencyMs);
    const sorted = [...latencies].sort((a, b) => a - b);
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : null;
    const p95LatencyMs =
      sorted.length > 0
        ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
        : null;
    const lastLatencyMs = jarvisTtsTelemetryEvents.length > 0 ? jarvisTtsTelemetryEvents[0].latencyMs : null;
    const cacheHitRatePercent =
      jarvisTtsTotalRequests > 0
        ? Math.round((jarvisTtsCacheHits / jarvisTtsTotalRequests) * 100)
        : 0;

    let healthStatus: 'nominal' | 'degraded' | 'cooldown' | 'unconfigured' | 'idle' = 'idle';
    if (!apiKeyPresent) {
      healthStatus = 'unconfigured';
    } else if (now < jarvisTtsCooldownUntil) {
      healthStatus = 'cooldown';
    } else if (jarvisTtsTelemetryEvents.length > 0) {
      const recent = jarvisTtsTelemetryEvents.slice(0, 5);
      const recentErrors = recent.filter((e) => e.status !== 'ok').length;
      const latestBad = recent[0].status !== 'ok';
      if (latestBad || recentErrors >= 2 || (avgLatencyMs !== null && avgLatencyMs > 5500)) {
        healthStatus = 'degraded';
      } else {
        healthStatus = 'nominal';
      }
    }

    return {
      healthStatus,
      totalRequests: jarvisTtsTotalRequests,
      cacheHits: jarvisTtsCacheHits,
      upstreamRequests: jarvisTtsUpstreamRequests,
      errorCount: jarvisTtsErrorCount,
      lastLatencyMs,
      avgLatencyMs,
      p95LatencyMs,
      cacheSize: jarvisTtsCache.size,
      cacheMax: JARVIS_TTS_CACHE_MAX,
      cacheEvictions: jarvisTtsCacheEvictions,
      cacheHitRatePercent,
      lastCheckAt: jarvisTtsLastCheckAt,
    };
  }

  function recordJarvisTtsTelemetry(eventInput: Omit<JarvisTtsTelemetryEvent, 'id' | 'timestamp'>) {
    jarvisTtsEventSeq += 1;
    const event: JarvisTtsTelemetryEvent = {
      id: `jtts-${Date.now()}-${jarvisTtsEventSeq}`,
      timestamp: new Date().toISOString(),
      ...eventInput,
    };
    jarvisTtsTelemetryEvents.unshift(event);
    if (jarvisTtsTelemetryEvents.length > JARVIS_TELEMETRY_MAX_EVENTS) {
      jarvisTtsTelemetryEvents.length = JARVIS_TELEMETRY_MAX_EVENTS;
    }
    jarvisTtsLastCheckAt = event.timestamp;

    const summary = buildJarvisTelemetrySummary();
    console.log(
      `[JARVIS TTS] ${event.latencyMs}ms | cache=${event.cached ? 'HIT' : 'MISS'} | status=${event.status} | chars=${event.textLength} | health=${summary.healthStatus} | hitRate=${summary.cacheHitRatePercent}% (${summary.cacheSize}/${summary.cacheMax})`
    );
    return { event, summary };
  }

  function runAutomatedJarvisTelemetryCheck() {
    pruneExpiredJarvisCache();
    jarvisTtsLastCheckAt = new Date().toISOString();
    const summary = buildJarvisTelemetrySummary();
    if (summary.totalRequests > 0) {
      console.log(
        `[JARVIS TTS Telemetry Check] health=${summary.healthStatus} | total=${summary.totalRequests} | avg=${summary.avgLatencyMs ?? '-'}ms | p95=${summary.p95LatencyMs ?? '-'}ms | cache=${summary.cacheSize}/${summary.cacheMax} (${summary.cacheHitRatePercent}% hits, ${summary.cacheEvictions} evictions)`
      );
    }
    return summary;
  }

  const jarvisTelemetryInterval = setInterval(() => {
    runAutomatedJarvisTelemetryCheck();
  }, 60_000);
  if (typeof jarvisTelemetryInterval.unref === 'function') {
    jarvisTelemetryInterval.unref();
  }

  app.get('/api/tts/jarvis/telemetry', (_req, res) => {
    const summary = runAutomatedJarvisTelemetryCheck();
    res.json({
      summary,
      events: jarvisTtsTelemetryEvents.slice(0, 25),
    });
  });

  app.post('/api/tts/jarvis', async (req, res) => {
    const reqStart = performance.now();
    let cleanTextLen = 0;
    try {
      const { text, mode } = req.body as {
        text?: string;
        mode?: string;
      };

      if (mode !== 'jarvis') {
        return res.status(400).json({
          error: 'ElevenLabs TTS is exclusively enabled for JARVIS Mode.',
          code: 'mode_restricted',
          fallback: true,
        });
      }

      const cleanText = sanitizeJarvisSpeechText(typeof text === 'string' ? text : '');
      cleanTextLen = cleanText.length;
      if (!cleanText) {
        return res.status(400).json({
          error: 'Text is required for JARVIS TTS.',
          code: 'empty_text',
          fallback: true,
        });
      }

      jarvisTtsTotalRequests += 1;

      const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
      if (!apiKey) {
        jarvisTtsErrorCount += 1;
        const latencyMs = Math.max(1, Math.round(performance.now() - reqStart));
        const telemetry = recordJarvisTtsTelemetry({
          latencyMs,
          cached: false,
          status: 'not_configured',
          textLength: cleanTextLen,
        });
        return res.status(503).json({
          error: 'ELEVENLABS_API_KEY is not configured on the server.',
          code: 'not_configured',
          fallback: true,
          telemetry,
        });
      }

      const voiceId = (
        process.env.ELEVENLABS_JARVIS_VOICE_ID || DEFAULT_ELEVENLABS_JARVIS_VOICE_ID
      ).trim();
      const cacheKey = `${voiceId}:${cleanText}`;
      const now = Date.now();

      const cached = jarvisTtsCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        // Promote entry to most-recently-used position in O(1)
        jarvisTtsCache.delete(cacheKey);
        jarvisTtsCache.set(cacheKey, cached);
        jarvisTtsCacheHits += 1;
        const latencyMs = Math.max(1, Math.round(performance.now() - reqStart));
        const telemetry = recordJarvisTtsTelemetry({
          latencyMs,
          cached: true,
          status: 'ok',
          textLength: cleanTextLen,
          audioBytes: cached.audioBytes,
        });
        return res.json({
          audioBase64: cached.audioBase64,
          mimeType: 'audio/mpeg',
          provider: 'elevenlabs',
          cached: true,
          telemetry,
        });
      }
      if (cached) {
        jarvisTtsCache.delete(cacheKey);
      }

      if (now < jarvisTtsCooldownUntil) {
        jarvisTtsErrorCount += 1;
        const latencyMs = Math.max(1, Math.round(performance.now() - reqStart));
        const telemetry = recordJarvisTtsTelemetry({
          latencyMs,
          cached: false,
          status: 'rate_limited',
          textLength: cleanTextLen,
        });
        return res.status(429).json({
          error: 'ElevenLabs TTS is temporarily cooling down due to API usage limits.',
          code: 'rate_limited',
          fallback: true,
          telemetry,
        });
      }

      let pending = jarvisTtsInFlight.get(cacheKey);
      if (!pending) {
        jarvisTtsUpstreamRequests += 1;
        pending = (async () => {
          const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
          const upstream = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'xi-api-key': apiKey,
              'Content-Type': 'application/json',
              Accept: 'audio/mpeg',
            },
            body: JSON.stringify({
              text: cleanText,
              model_id: 'eleven_multilingual_v2',
              voice_settings: {
                stability: 0.5,
                similarity_boost: 0.78,
              },
            }),
            signal: AbortSignal.timeout(12000),
          });

          if (!upstream.ok) {
            const status = upstream.status;
            if (status === 429) {
              jarvisTtsCooldownUntil = Date.now() + 60_000;
            } else if (status === 401 || status === 402 || status === 403) {
              jarvisTtsCooldownUntil = Date.now() + 120_000;
            }
            const err = new Error(`ElevenLabs TTS request failed (status ${status}).`) as Error & {
              statusCode?: number;
            };
            err.statusCode = status === 429 ? 429 : 502;
            throw err;
          }

          const arrBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length === 0) {
            throw new Error('ElevenLabs returned empty audio.');
          }
          const b64 = buf.toString('base64');

          setJarvisTtsLru(cacheKey, {
            audioBase64: b64,
            audioBytes: buf.length,
            expiresAt: Date.now() + JARVIS_TTS_CACHE_TTL_MS,
          });
          return { audioBase64: b64, audioBytes: buf.length };
        })().finally(() => {
          jarvisTtsInFlight.delete(cacheKey);
        });
        jarvisTtsInFlight.set(cacheKey, pending);
      }

      const result = await pending;
      const latencyMs = Math.max(1, Math.round(performance.now() - reqStart));
      const telemetry = recordJarvisTtsTelemetry({
        latencyMs,
        cached: false,
        status: 'ok',
        textLength: cleanTextLen,
        audioBytes: result.audioBytes,
      });
      return res.json({
        audioBase64: result.audioBase64,
        mimeType: 'audio/mpeg',
        provider: 'elevenlabs',
        cached: false,
        telemetry,
      });
    } catch (err) {
      jarvisTtsErrorCount += 1;
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? ((err as { statusCode: number }).statusCode as number)
          : 502;
      const latencyMs = Math.max(1, Math.round(performance.now() - reqStart));
      const telemetry = recordJarvisTtsTelemetry({
        latencyMs,
        cached: false,
        status: statusCode === 429 ? 'rate_limited' : 'error',
        textLength: cleanTextLen,
      });
      return res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'ElevenLabs TTS unavailable.',
        code: statusCode === 429 ? 'rate_limited' : 'tts_unavailable',
        fallback: true,
        telemetry,
      });
    }
  });

  // 2. Text-to-Speech via Gemini 3.8 Flash Lite TTS (GF Mode & non-JARVIS fallback)
  app.post('/api/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const { text, voiceName } = req.body as {
        text?: string;
        voiceName?: string;
      };

      const cleanText = (text || '').trim().slice(0, 500);
      if (!cleanText) {
        return res.status(400).json({ error: 'Text is required for TTS.' });
      }

      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const chosenVoice = allowedVoices.includes(voiceName || '') ? voiceName! : 'Zephyr';

      const tryTts = async (
        client: GoogleGenAI,
        model: string,
        includeSpeechConfig: boolean
      ) => {
        return client.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [{ text: cleanText }],
            },
          ],
          config: includeSpeechConfig
            ? {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: chosenVoice },
                  },
                },
              }
            : {
                responseModalities: ['AUDIO'],
              },
        });
      };

      let base64Audio: string | undefined;

      if (ttsMode !== 'live') {
        const candidates: Array<{
          mode: 'v1beta' | 'v1alpha' | 'default' | 'minimal';
          client: GoogleGenAI;
          includeSpeechConfig: boolean;
        }> = [
          { mode: 'v1beta', client: aiV1Beta, includeSpeechConfig: true },
          { mode: 'v1alpha', client: aiV1Alpha, includeSpeechConfig: true },
          { mode: 'default', client: ai, includeSpeechConfig: true },
          { mode: 'minimal', client: aiV1Beta, includeSpeechConfig: false },
        ];

        const ordered = [
          ...candidates.filter((c) => c.mode === ttsMode),
          ...candidates.filter((c) => c.mode !== ttsMode),
        ];

        let allNotFound = true;
        for (const candidate of ordered) {
          try {
            const response = await tryTts(
              candidate.client,
              'gemini-3.8-flash-lite-tts',
              candidate.includeSpeechConfig
            );
            const audioData =
              response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (audioData) {
              base64Audio = audioData;
              ttsMode = candidate.mode;
              allNotFound = false;
              break;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes('404') && !msg.includes('NOT_FOUND')) {
              allNotFound = false;
            }
          }
        }

        if (!base64Audio && allNotFound) {
          ttsMode = 'live';
        }
      }

      if (!base64Audio) {
        const liveTts = await runLiveTurnFallback({
          systemInstruction:
            'You are a natural voice narrator. Speak the exact text provided by the user clearly, warmly, and verbatim without adding extra words.',
          voiceName: chosenVoice,
          turns: [
            {
              role: 'user',
              parts: [{ text: `Read this aloud verbatim:\n${cleanText}` }],
            },
          ],
          enableTools: false,
        });
        base64Audio = liveTts.audioBase64;
      }

      if (!base64Audio) {
        return res.status(500).json({ error: 'No audio returned from TTS model.' });
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Proactive Screen / Camera Awareness & Always-Ask Question Check
  app.post('/api/awareness-check', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }

      const {
        imageBase64,
        source,
        persona,
        userName,
        memories,
        appName,
        recentMessages,
        alwaysAskQuestions,
        speechLang,
      } = req.body as {
        appName?: string;
        imageBase64?: string;
        source?: 'screen' | 'camera';
        persona?: { name?: string; systemPrompt?: string };
        userName?: string;
        memories?: Array<{ category: string; content: string }>;
        recentMessages?: Array<{ role: string; text: string }>;
        alwaysAskQuestions?: boolean;
        speechLang?: string;
      };

      if (!imageBase64 && !alwaysAskQuestions) {
        return res.status(400).json({ error: 'imageBase64 or alwaysAskQuestions is required.' });
      }

      const memText =
        memories && memories.length > 0
          ? memories.slice(0, 10).map((m) => `- ${m.content}`).join('\n')
          : 'None';

      const recentText =
        recentMessages && recentMessages.length > 0
          ? recentMessages
              .slice(-6)
              .map((m) => `${m.role}: ${m.text}`)
              .join('\n')
          : 'No prior messages yet.';

      const langGuide =
        speechLang === 'bn-BD'
          ? 'Speak naturally in friendly Banglish/Bangla (or match the recent conversation language).'
          : 'Match the user recent language (English or Bangla/Banglish).';

      const parts: Array<Record<string, unknown>> = [];
      if (imageBase64) {
        const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: cleanBase64,
          },
        });
      }

      parts.push({
        text: `You are ${persona?.name || 'Nova'} (${appName || 'Nova AI'}), a warm live companion.
${persona?.systemPrompt ? `Personality: ${persona.systemPrompt}` : ''}
User: ${userName || 'Friend'}
${imageBase64 ? `You are seeing the user via ${source === 'camera' ? 'live webcam' : 'screen share'} right now.` : 'No visual snapshot attached.'}
Saved Memories:
${memText}

Recent Conversation (NEVER repeat these questions or topics):
${recentText}

${langGuide}
Task: ${alwaysAskQuestions ? `In 1 brief natural sentence (under 20 words), comment on what is visible or ask ${userName || 'them'} one short fresh check-in question.` : `Only if something clearly needs attention on the ${source || 'screen'}, state it in 1 brief sentence (under 18 words) without asking unnecessary questions; otherwise reply strictly with "SILENT".`}`,
      });

      let text = '';
      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        text = (response.text || '').trim();
      } catch {
        const liveRes = await runLiveTurnFallback({
          systemInstruction: `You are ${persona?.name || 'Nova'} (${appName || 'Nova AI'}).`,
          turns: [
            {
              role: 'user',
              parts: parts.filter((p) => 'text' in p),
            },
          ],
        });
        text = liveRes.reply.trim();
      }

      const shouldSpeak = text !== '' && !text.toUpperCase().startsWith('SILENT');
      res.json({ shouldSpeak, comment: shouldSpeak ? text : '' });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3a. Nova Personal Browser — YouTube Search & Embed-Verified Playable Video Resolver
  app.get('/api/browser/youtube-search', async (req, res) => {
    try {
      const query = String(req.query.q || '').trim();
      if (!query) {
        return res.status(400).json({ error: 'Search query q is required.' });
      }

      const candidates: Array<{
        videoId: string;
        title: string;
        channel: string;
        duration?: string;
        thumbnail: string;
        url: string;
        embeddable?: boolean;
      }> = [];

      // Attempt direct YouTube search HTML extraction first (fast & free)
      try {
        const ytRes = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (ytRes.ok) {
          const html = await ytRes.text();
          const marker = 'var ytInitialData = ';
          const startIdx = html.indexOf(marker);
          if (startIdx !== -1) {
            const jsonStart = startIdx + marker.length;
            const endIdx = html.indexOf(';</script>', jsonStart);
            if (endIdx !== -1) {
              const rawJson = html.slice(jsonStart, endIdx);
              const parsed = JSON.parse(rawJson) as Record<string, unknown>;
              const seenIds = new Set<string>();

              const walk = (node: unknown) => {
                if (!node || typeof node !== 'object' || candidates.length >= 12) return;
                if (Array.isArray(node)) {
                  for (const item of node) walk(item);
                  return;
                }
                const obj = node as Record<string, unknown>;
                const vr = obj.videoRenderer as Record<string, unknown> | undefined;
                if (vr && typeof vr.videoId === 'string' && !seenIds.has(vr.videoId)) {
                  const vid = vr.videoId;
                  if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
                    seenIds.add(vid);
                    const titleRuns = (vr.title as { runs?: Array<{ text?: string }> } | undefined)?.runs;
                    const title =
                      titleRuns?.map((r) => r.text || '').join('').trim() ||
                      `YouTube Video (${vid})`;
                    const ownerRuns = (vr.ownerText as { runs?: Array<{ text?: string }> } | undefined)?.runs;
                    const channel = ownerRuns?.map((r) => r.text || '').join('').trim() || 'YouTube';
                    const dur = (vr.lengthText as { simpleText?: string } | undefined)?.simpleText || '';
                    candidates.push({
                      videoId: vid,
                      title,
                      channel,
                      duration: dur,
                      thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                      url: `https://www.youtube.com/watch?v=${vid}`,
                    });
                  }
                }
                for (const val of Object.values(obj)) {
                  walk(val);
                }
              };
              walk(parsed);
            }
          }
        }
      } catch {
        // Fall through to Gemini Search Grounding fallback below
      }

      // Fallback using Gemini Google Search grounding if direct YouTube HTML parsing yielded 0 videos
      if (candidates.length === 0 && process.env.GEMINI_API_KEY) {
        try {
          const searchResp = await generateContentResilient({
            model: 'gemini-4-hydrogen',
            contents: `Find real YouTube music/video watch URLs for: "${query}". Return concise lines with title and https://www.youtube.com/watch?v=... link.`,
            config: {
              tools: [{ googleSearch: {} }],
              toolConfig: { includeServerSideToolInvocations: true },
            },
          });
          const textBlob = searchResp.text || '';
          const chunks =
            searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
          const candidateUrls = [
            ...chunks.map((c) => ({ uri: c.web?.uri || '', title: c.web?.title || '' })),
            ...Array.from(textBlob.matchAll(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/g)).map(
              (m) => ({ uri: m[0], title: query })
            ),
          ];
          const seen = new Set<string>();
          for (const item of candidateUrls) {
            const match = item.uri.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
            if (match && !seen.has(match[1])) {
              seen.add(match[1]);
              candidates.push({
                videoId: match[1],
                title: item.title || `${query} — YouTube`,
                channel: 'YouTube Search',
                thumbnail: `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`,
                url: `https://www.youtube.com/watch?v=${match[1]}`,
              });
            }
          }
        } catch {
          // ignore fallback error
        }
      }

      // Verify embed playability via YouTube oEmbed in parallel so owner-blocked (401) videos are skipped
      const checked = await Promise.all(
        candidates.slice(0, 12).map(async (item) => {
          try {
            const oembedRes = await fetch(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(item.url)}&format=json`,
              {
                headers: { 'User-Agent': 'Mozilla/5.0' },
                signal: AbortSignal.timeout(2500),
              }
            );
            return { ...item, embeddable: oembedRes.status === 200 };
          } catch {
            return { ...item, embeddable: true };
          }
        })
      );

      // Put embeddable videos first while preserving search relevance order within each group
      const results = [
        ...checked.filter((v) => v.embeddable !== false),
        ...checked.filter((v) => v.embeddable === false),
      ].slice(0, 10);

      res.json({ query, results });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3a-2. Nova Personal Browser — SSRF-Safe Web Browse, Live Proxy & Site Search
  const isPrivateIp = (ip: string): boolean => {
    if (!net.isIP(ip)) return false;
    if (net.isIPv4(ip)) {
      const parts = ip.split('.').map(Number);
      if (parts[0] === 10) return true;
      if (parts[0] === 127) return true;
      if (parts[0] === 0) return true;
      if (parts[0] === 169 && parts[1] === 254) return true;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
      if (parts[0] === 192 && parts[1] === 168) return true;
      return false;
    }
    const lower = ip.toLowerCase();
    return (
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.includes('127.0.0.1')
    );
  };

  const validatePublicHttpUrl = async (rawUrl: string): Promise<URL> => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http and https URLs are permitted.');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateIp(host)
    ) {
      throw new Error('Local or private network URLs are blocked.');
    }
    try {
      const resolved = await dns.lookup(host, { all: true });
      if (resolved.some((r) => isPrivateIp(r.address))) {
        throw new Error('Target host resolves to a restricted private IP.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('restricted')) throw err;
    }
    return parsed;
  };

  const fetchPublicWithSafeRedirects = async (rawUrl: string): Promise<{ finalUrl: URL; response: Response }> => {
    let current = await validatePublicHttpUrl(rawUrl);
    for (let hop = 0; hop < 5; hop++) {
      const resp = await fetch(current.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });
      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) return { finalUrl: current, response: resp };
        const nextUrl = new URL(location, current).toString();
        current = await validatePublicHttpUrl(nextUrl);
        continue;
      }
      return { finalUrl: current, response: resp };
    }
    throw new Error('Too many redirects.');
  };

  // Helper: render an interactive, XSS-safe Search Engine Results Page inside the sandboxed Live Browser iframe
  const renderLiveSearchPage = async (query: string, engineLabel = 'Nova Web Search'): Promise<string> => {
    const cleanQ = query.trim();
    const results: Array<{ title: string; url: string; snippet: string; displayUrl: string }> = [];

    // 1. Try real live web results from DuckDuckGo HTML endpoint
    if (cleanQ) {
      try {
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQ)}`;
        const ddgRes = await fetch(ddgUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (ddgRes.ok) {
          const ddgHtml = await ddgRes.text();
          const blockRegex =
            /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)?/gi;
          let match: RegExpExecArray | null;
          const seen = new Set<string>();
          while ((match = blockRegex.exec(ddgHtml)) !== null && results.length < 12) {
            let rawHref = match[1].replace(/&amp;/g, '&');
            if (rawHref.startsWith('//')) rawHref = `https:${rawHref}`;
            try {
              const parsed = new URL(rawHref, 'https://html.duckduckgo.com');
              const uddg = parsed.searchParams.get('uddg');
              if (uddg && /^https?:\/\//i.test(uddg)) {
                rawHref = uddg;
              }
            } catch {
              // keep rawHref
            }
            if (!/^https?:\/\//i.test(rawHref) || seen.has(rawHref)) continue;
            seen.add(rawHref);
            const title = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
            const snippetRaw = match[3] || match[4] || '';
            const snippet = snippetRaw.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
            let displayUrl = rawHref;
            try {
              const u = new URL(rawHref);
              displayUrl = `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`;
            } catch {
              // ignore
            }
            if (title) {
              results.push({ title, url: rawHref, snippet, displayUrl });
            }
          }
        }
      } catch {
        // Fallback below
      }
    }

    // 2. Supplement or fallback with Wikipedia Search + Gemini Google Search Grounding
    if (cleanQ && results.length < 3) {
      try {
        const wikiRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&utf8=&format=json&srlimit=5`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (wikiRes.ok) {
          const wikiJson = (await wikiRes.json()) as {
            query?: { search?: Array<{ title: string; snippet: string }> };
          };
          for (const item of wikiJson.query?.search || []) {
            const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
            if (!results.some((r) => r.url === url)) {
              results.push({
                title: `${item.title} — Wikipedia`,
                url,
                snippet: item.snippet.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').trim(),
                displayUrl: `en.wikipedia.org/wiki/${item.title.replace(/ /g, '_')}`,
              });
            }
          }
        }
      } catch {
        // ignore
      }
    }

    let aiQuickAnswer = '';
    if (cleanQ && results.length < 4 && process.env.GEMINI_API_KEY) {
      try {
        const resp = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: `Search query: "${cleanQ}". Give a concise 2-sentence factual overview with real web sources.`,
          config: {
            tools: [{ googleSearch: {} }],
            toolConfig: { includeServerSideToolInvocations: true },
          },
        });
        aiQuickAnswer = (resp.text || '').trim();
        const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        for (const c of chunks) {
          const uri = c.web?.uri;
          if (uri && /^https?:\/\//i.test(uri) && !results.some((r) => r.url === uri)) {
            let displayUrl = uri;
            try {
              const u = new URL(uri);
              displayUrl = u.hostname;
            } catch {
              // ignore
            }
            results.push({
              title: c.web?.title || displayUrl,
              url: uri,
              snippet: 'Live web source',
              displayUrl,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    const resultCardsHtml = results.length
      ? results
          .map(
            (r) => `<article class="card">
              <div class="domain">${escapeHtml(r.displayUrl)}</div>
              <a class="title" href="${escapeHtml(r.url)}">${escapeHtml(r.title)}</a>
              ${r.snippet ? `<p class="snippet">${escapeHtml(r.snippet)}</p>` : ''}
            </article>`
          )
          .join('')
      : `<div class="empty">Type a search query above or enter any URL (like <strong>en.wikipedia.org</strong>, <strong>github.com</strong>, or <strong>bbc.com</strong>) to browse live pages.</div>`;

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${cleanQ ? `${escapeHtml(cleanQ)} - ${escapeHtml(engineLabel)}` : escapeHtml(engineLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #0b111b; color: #e2e8f0; }
    .topbar { position: sticky; top: 0; z-index: 10; background: #111927; border-bottom: 1px solid rgba(255,255,255,0.08); padding: 14px 20px; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .brand { font-weight: 700; font-size: 15px; color: #38bdf8; letter-spacing: 0.02em; white-space: nowrap; }
    .searchform { flex: 1; max-width: 640px; display: flex; gap: 8px; min-width: 220px; }
    .searchform input { flex: 1; background: #070b12; border: 1px solid rgba(56,189,248,0.28); border-radius: 999px; padding: 9px 16px; color: #f8fafc; font-size: 13px; outline: none; }
    .searchform input:focus { border-color: #22d3ee; }
    .searchform button { background: #22d3ee; color: #082f49; border: 0; border-radius: 999px; padding: 9px 18px; font-weight: 600; font-size: 12px; cursor: pointer; }
    .main { max-width: 780px; margin: 0 auto; padding: 20px; }
    .quick { background: rgba(34,211,238,0.08); border: 1px solid rgba(34,211,238,0.24); border-radius: 12px; padding: 14px 16px; margin-bottom: 18px; font-size: 13px; line-height: 1.55; color: #cffafe; }
    .card { padding: 14px 16px; border-radius: 12px; background: #101826; border: 1px solid rgba(255,255,255,0.06); margin-bottom: 12px; transition: border-color .15s; }
    .card:hover { border-color: rgba(56,189,248,0.35); }
    .domain { font-size: 11px; color: #94a3b8; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .title { display: inline-block; font-size: 15px; font-weight: 600; color: #38bdf8; text-decoration: none; margin-bottom: 4px; }
    .title:hover { text-decoration: underline; }
    .snippet { margin: 4px 0 0; font-size: 13px; color: #cbd5e1; line-height: 1.5; }
    .empty { padding: 32px 20px; text-align: center; color: #94a3b8; font-size: 13px; background: #101826; border-radius: 12px; border: 1px solid rgba(255,255,255,0.06); }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; justify-content: center; }
    .chip { padding: 6px 12px; border-radius: 999px; background: #141e2e; border: 1px solid rgba(255,255,255,0.09); color: #cbd5e1; font-size: 12px; text-decoration: none; }
    .chip:hover { border-color: #38bdf8; color: #38bdf8; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">Nova Search</div>
    <form class="searchform" method="get" action="https://www.google.com/search">
      <input type="text" name="q" value="${escapeHtml(cleanQ)}" placeholder="Search the web..." autofocus />
      <button type="submit">Search</button>
    </form>
  </header>
  <main class="main">
    ${aiQuickAnswer ? `<div class="quick">${escapeHtml(aiQuickAnswer)}</div>` : ''}
    ${resultCardsHtml}
    ${
      !cleanQ
        ? `<div class="chips">
            <a class="chip" href="https://en.wikipedia.org">Wikipedia</a>
            <a class="chip" href="https://github.com/trending">GitHub Trending</a>
            <a class="chip" href="https://www.bbc.com/news">BBC News</a>
            <a class="chip" href="https://news.ycombinator.com">Hacker News</a>
            <a class="chip" href="https://developer.mozilla.org">MDN Docs</a>
          </div>`
        : ''
    }
  </main>
  <script>
    (function(){
      window.parent.postMessage({ type: 'nova_proxy_title', title: document.title }, '*');
      document.addEventListener('click', function(ev) {
        var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
        if (!a) return;
        var href = a.getAttribute('href') || '';
        if (/^https?:/i.test(href)) {
          ev.preventDefault();
          window.parent.postMessage({ type: 'nova_proxy_navigate', url: href }, '*');
        }
      }, true);
      document.addEventListener('submit', function(ev) {
        var form = ev.target;
        if (!form) return;
        ev.preventDefault();
        var input = form.querySelector('input[name="q"]');
        var q = input ? input.value.trim() : '';
        if (q) {
          window.parent.postMessage({ type: 'nova_proxy_navigate', url: 'https://www.google.com/search?q=' + encodeURIComponent(q) }, '*');
        }
      }, true);
    })();
  </script>
</body>
</html>`;
  };

  // Live Interactive Web Proxy (rendered exclusively inside sandboxed null-origin iframe without allow-same-origin)
  app.get('/api/browser/proxy', async (req, res) => {
    try {
      const target = String(req.query.url || '').trim();
      if (!target) {
        return res.status(400).send('Missing url parameter.');
      }

      // Intercept Google / Bing / DuckDuckGo search URLs directly so web search always renders real clickable results
      try {
        const parsedTarget = await validatePublicHttpUrl(target);
        const host = parsedTarget.hostname.toLowerCase();
        const isGoogle = host === 'google.com' || host === 'www.google.com';
        const isDdg = host === 'duckduckgo.com' || host === 'www.duckduckgo.com';
        const isBing = host === 'bing.com' || host === 'www.bing.com';
        if (isGoogle || isDdg || isBing) {
          const q = (parsedTarget.searchParams.get('q') || '').trim();
          const serpHtml = await renderLiveSearchPage(q, isGoogle ? 'Google Search' : 'Web Search');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          return res.send(serpHtml);
        }
      } catch (valErr) {
        return res.status(400).send(
          `<!doctype html><html><body style="background:#0b1019;color:#e2e8f0;font-family:sans-serif;padding:24px;"><h3>Blocked or Invalid URL</h3><p>${escapeHtml(valErr instanceof Error ? valErr.message : 'Unable to load URL')}</p></body></html>`
        );
      }

      let fetched: { finalUrl: URL; response: Response };
      try {
        fetched = await fetchPublicWithSafeRedirects(target);
      } catch (valErr) {
        return res.status(400).send(
          `<!doctype html><html><body style="background:#0b1019;color:#e2e8f0;font-family:sans-serif;padding:24px;"><h3>Blocked or Unable to Load URL</h3><p>${escapeHtml(valErr instanceof Error ? valErr.message : 'Unable to load URL')}</p></body></html>`
        );
      }

      const { finalUrl, response: pageRes } = fetched;
      const contentType = pageRes.headers.get('content-type') || '';

      if (!pageRes.ok || !contentType.includes('text/html')) {
        return res.status(200).send(
          `<!doctype html><html><body style="background:#0b1019;color:#cbd5e1;font-family:system-ui,sans-serif;padding:28px;line-height:1.6;">
            <div style="max-width:560px;margin:24px auto;padding:20px;border:1px solid rgba(56,189,248,0.25);border-radius:12px;background:#101826;">
              <h3 style="margin:0 0 8px;color:#38bdf8;">Site Requires Native Chrome / Firefox Session</h3>
              <p style="margin:0 0 14px;font-size:13px;color:#94a3b8;">
                <strong>${escapeHtml(finalUrl.hostname)}</strong> returned status ${pageRes.status} (${escapeHtml(contentType || 'non-HTML')}) for embedded sessions.
                Switch to <strong>AI Reader</strong> or click <strong>Open Real Browser</strong> / <strong>PC</strong> in the toolbar to launch it in your full browser with saved logins.
              </p>
              <a href="${escapeHtml(finalUrl.toString())}" target="_blank" rel="noopener noreferrer"
                style="display:inline-block;padding:8px 14px;background:#22d3ee;color:#082f49;font-weight:600;font-size:12px;border-radius:8px;text-decoration:none;">
                Open ${escapeHtml(finalUrl.hostname)} in Real Browser
              </a>
            </div>
          </body></html>`
        );
      }

      const rawHtml = (await pageRes.text()).slice(0, 1_500_000);
      const cleanHtml = rawHtml
        .replace(/<meta[^>]+http-equiv=["']?(?:Content-Security-Policy|X-Frame-Options)["']?[^>]*>/gi, '')
        .replace(/\sintegrity=["'][^"']*["']/gi, '')
        .replace(/(<(?:a|form)\b[^>]*?\btarget=)["'](?:_top|_parent|_blank)["']/gi, '$1"_self"')
        .replace(/(<img\b[^>]*?\bdata-src=["']([^"']+)["'][^>]*?)(?=>)/gi, (full, prefix, dataSrc) =>
          /\bsrc=/.test(full) ? full : `${prefix} src="${dataSrc}"`
        );

      const bridgeScript = `<script>
(function(){
  try {
    if (document.title) {
      window.parent.postMessage({ type: 'nova_proxy_title', title: document.title }, '*');
    }
  } catch (_) {}

  document.addEventListener('click', function(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var rawHref = a.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || /^javascript:/i.test(rawHref)) {
      if (/^javascript:/i.test(rawHref)) ev.preventDefault();
      return;
    }
    try {
      var abs = new URL(rawHref, document.baseURI).toString();
      if (/^https?:/i.test(abs)) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'nova_proxy_navigate', url: abs }, '*');
      }
    } catch (_) {}
  }, true);

  document.addEventListener('submit', function(ev) {
    var form = ev.target;
    if (!form || !form.tagName || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') return;
    ev.preventDefault();
    try {
      var action = form.getAttribute('action') || document.baseURI;
      var targetUrl = new URL(action, document.baseURI);
      var fd = new FormData(form);
      fd.forEach(function(val, key) {
        if (typeof val === 'string') targetUrl.searchParams.set(key, val);
      });
      if (/^https?:/i.test(targetUrl.toString())) {
        window.parent.postMessage({ type: 'nova_proxy_navigate', url: targetUrl.toString() }, '*');
      }
    } catch (_) {}
  }, true);

  window.open = function(u) {
    try {
      if (u) {
        var abs = new URL(String(u), document.baseURI).toString();
        if (/^https?:/i.test(abs)) {
          window.parent.postMessage({ type: 'nova_proxy_navigate', url: abs }, '*');
        }
      }
    } catch (_) {}
    return null;
  };
})();
</script>`;

      const baseTag = `<base href="${escapeHtml(finalUrl.toString())}" target="_self">`;
      let outHtml = cleanHtml;
      if (/<head[^>]*>/i.test(outHtml)) {
        outHtml = outHtml.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
      } else {
        outHtml = `${baseTag}${outHtml}`;
      }
      if (/<\/body>/i.test(outHtml)) {
        outHtml = outHtml.replace(/<\/body>/i, `${bridgeScript}</body>`);
      } else {
        outHtml = `${outHtml}${bridgeScript}`;
      }

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(outHtml);
    } catch (err) {
      res.status(500).send(
        `<!doctype html><html><body style="background:#0b1019;color:#fda4af;font-family:sans-serif;padding:24px;">Proxy load failed: ${escapeHtml(err instanceof Error ? err.message : 'Unknown error')}</body></html>`
      );
    }
  });

  function escapeHtml(input: string): string {
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  app.post('/api/browser/web-browse', async (req, res) => {
    try {
      const { url, query, site } = (req.body || {}) as {
        url?: string;
        query?: string;
        site?: string;
      };

      const cleanUrl = (url || '').trim();
      const cleanQuery = (query || '').trim();

      if (cleanUrl && /^https?:\/\//i.test(cleanUrl) && !cleanQuery) {
        let safeUrl: URL;
        try {
          safeUrl = await validatePublicHttpUrl(cleanUrl);
        } catch (valErr) {
          return res.status(400).json({
            error: valErr instanceof Error ? valErr.message : 'Invalid URL.',
          });
        }

        try {
          const { finalUrl, response: pageRes } = await fetchPublicWithSafeRedirects(safeUrl.toString());
          const contentType = pageRes.headers.get('content-type') || '';
          if (pageRes.ok && contentType.includes('text/html')) {
            const html = (await pageRes.text()).slice(0, 300_000);
            const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            const title = (titleMatch?.[1] || finalUrl.hostname).replace(/\s+/g, ' ').trim();
            const stripped = html
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/g, ' ')
              .replace(/&amp;/g, '&')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 1400);

            const links: Array<{ title: string; url: string }> = [];
            const linkRegex = /<a[^>]+href=["'](https?:\/\/[^"'#\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
            let m: RegExpExecArray | null;
            const seen = new Set<string>();
            while ((m = linkRegex.exec(html)) !== null && links.length < 10) {
              const href = m[1];
              const linkText = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
              if (linkText.length > 2 && !seen.has(href)) {
                seen.add(href);
                links.push({ title: linkText.slice(0, 80), url: href });
              }
            }

            if (stripped.length > 80) {
              return res.json({
                title,
                url: finalUrl.toString(),
                summary: stripped,
                links,
                proxySupported: true,
              });
            }
          }
        } catch {
          // Fall through to Gemini search summary if site restricts raw HTML fetch
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          title: cleanQuery || cleanUrl || site || 'Nova Web',
          url: cleanUrl || 'https://www.google.com',
          summary: 'Loaded in Nova Personal Browser.',
          links: [],
          proxySupported: false,
        });
      }

      const siteScope =
        site === 'facebook'
          ? 'site:facebook.com '
          : site === 'instagram'
            ? 'site:instagram.com '
            : '';
      const searchPrompt = cleanQuery
        ? `Search the web for: ${siteScope}${cleanQuery}. Summarize key live results clearly in 3-5 concise bullet points.`
        : `Provide a live overview and helpful links for ${cleanUrl || site || 'the web'}.`;

      const resp = await generateContentResilient({
        model: 'gemini-4-hydrogen',
        contents: searchPrompt,
        config: {
          tools: [{ googleSearch: {} }],
          toolConfig: { includeServerSideToolInvocations: true },
        },
      });

      const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const links = chunks
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .slice(0, 8)
        .map((w) => ({
          title: w.title || w.uri,
          url: w.uri,
        }));

      const targetUrl =
        cleanUrl ||
        (cleanQuery
          ? `https://www.google.com/search?q=${encodeURIComponent(cleanQuery)}`
          : 'https://www.google.com');

      res.json({
        title: cleanQuery || site || cleanUrl || 'Nova Web Search',
        url: targetUrl,
        summary: (resp.text || 'Search complete.').trim(),
        links,
        proxySupported:
          site !== 'facebook' && site !== 'instagram' && site !== 'whatsapp' && site !== 'spotify',
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3b. Daily AI Briefing (Personalized Summary)
  app.post('/api/daily-briefing', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }
      const {
        appName = 'Nova AI',
        personaName = 'Nova',
        userName = 'Friend',
        memories = [],
        headlines = [],
        pendingTasks = [],
      } = (req.body || {}) as {
        appName?: string;
        personaName?: string;
        userName?: string;
        memories?: Array<{ category: string; content: string; pinned?: boolean }>;
        headlines?: Array<{ title: string; category: string }>;
        pendingTasks?: Array<{ title: string; status: string }>;
      };

      const pinnedMem = memories.filter((m) => m.pinned).map((m) => `[PINNED] ${m.content}`);
      const recentMem = memories.slice(0, 8).map((m) => `- (${m.category}) ${m.content}`);
      const hlText = headlines.slice(0, 4).map((h) => `- [${h.category}] ${h.title}`).join('\n');
      const taskText = pendingTasks.slice(0, 4).map((t) => `- ${t.title} (${t.status})`).join('\n');

      const prompt = `You are ${personaName} from ${appName}. Prepare a warm, helpful, crisp Daily AI Briefing for ${userName}.
Local time: ${new Date().toLocaleString()}
Important Memories:
${[...pinnedMem, ...recentMem].join('\n') || 'None yet'}
World Headlines:
${hlText || 'None loaded yet'}
Recent Tasks:
${taskText || 'No open tasks'}

Write a structured 3-5 line briefing covering greeting, top priority/focus reminder, and 1 key world/tech takeaway so ${userName} feels organized and supported.`;

      let briefing = '';
      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: prompt,
        });
        briefing = (response.text || '').trim();
      } catch {
        try {
          const liveRes = await runLiveTurnFallback({
            systemInstruction: `You are ${personaName} from ${appName}.`,
            turns: [{ role: 'user', parts: [{ text: prompt }] }],
          });
          briefing = liveRes.reply.trim();
        } catch {
          const focusLine =
            pinnedMem[0] || recentMem[0] || 'Keep moving forward on your core goals today.';
          const worldLine = headlines[0]
            ? `World takeaway: ${headlines[0].title}.`
            : 'World telemetry is online in Your World.';
          briefing = `Good day ${userName}, I am ${personaName} (${appName}). Focus reminder: ${focusLine.replace(/^\[(PINNED|[^\]]+)\]\s*/i, '')} ${worldLine}`;
        }
      }

      res.json({
        briefing: briefing || `Good day ${userName}! You are all caught up on ${appName}.`,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Personalized Daily Web Picks (Memory + Google Search Grounding)
  app.post('/api/daily-picks', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }

      const { memories, userName } = req.body as {
        memories?: Array<{ category: string; content: string }>;
        userName?: string;
      };

      const memSummary =
        memories && memories.length > 0
          ? memories.map((m) => `- ${m.content}`).join('\n')
          : 'Technology, productivity, creative software, and AI companions.';

      try {
        const response = await generateContentResilient({
          model: 'gemini-4-hydrogen',
          contents: `Based on ${userName || 'the user'}'s saved memory profile:\n${memSummary}\n\nSearch the web for 4 timely, genuinely interesting articles, tools, or news stories today matching their interests. Return ONLY a valid JSON array of 4 objects with keys: "title", "summary" (1 crisp sentence), "topic" (1-2 words), and "url" (real URL from search results). No markdown fences.`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const rawText = (response.text || '[]')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();

        let picks: Array<{ title: string; summary: string; topic: string; url?: string }> = [];
        try {
          const parsed = JSON.parse(rawText);
          if (Array.isArray(parsed)) {
            picks = parsed.slice(0, 4);
          }
        } catch {
          picks = [];
        }

        const groundingChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const fallbackUrls = groundingChunks
          .map((c) => c.web?.uri)
          .filter((u): u is string => Boolean(u));

        const normalized = picks.map((p, idx) => ({
          id: `pick-${Date.now()}-${idx}`,
          title: String(p.title || 'Featured Web Pick'),
          summary: String(p.summary || 'Curated from your saved interests.'),
          topic: String(p.topic || 'Discovery'),
          url: p.url || fallbackUrls[idx] || undefined,
        }));

        return res.json({ picks: normalized });
      } catch {
        console.info('[Daily Picks] Routing recommendations through gemini-3.8-live');
        const liveRes = await runLiveTurnFallback({
          systemInstruction:
            'Recommend 3 concise daily ideas or discoveries matching the user profile, one per line starting with "- Title: 1 sentence summary".',
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `Based on these interests:\n${memSummary}\n\nList 3 tailored topics for ${userName || 'the user'} today, formatted as "- Title: Summary".`,
                },
              ],
            },
          ],
        });
        const lines = liveRes.reply
          .split(/\n+/)
          .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 3);
        const picks = lines.map((line, idx) => {
          const [t, ...rest] = line.split(':');
          return {
            id: `pick-live-${Date.now()}-${idx}`,
            title: (t || 'Daily Pick').slice(0, 56),
            summary: rest.join(':').trim() || line,
            topic: 'Curated',
          };
        });
        return res.json({ picks });
      }
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Face Lock Verification (Local reference snapshot vs Live webcam capture)
  app.post('/api/face-verify', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      }

      const { referenceImage, liveImage } = req.body as {
        referenceImage?: string;
        liveImage?: string;
      };

      if (!referenceImage || !liveImage) {
        return res.status(400).json({ error: 'Both reference and live camera images are required.' });
      }

      const refClean = referenceImage.replace(/^data:image\/\w+;base64,/, '');
      const liveClean = liveImage.replace(/^data:image\/\w+;base64,/, '');

      const response = await generateContentResilient({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: refClean } },
            { inlineData: { mimeType: 'image/jpeg', data: liveClean } },
            {
              text: 'Compare the two webcam photos carefully. Determine if both photos clearly show the same human face (Face Lock unlock check). If no clear human face is visible in the second photo, return match: false.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              match: { type: Type.BOOLEAN },
              confidence: { type: Type.NUMBER },
              reason: { type: Type.STRING },
            },
            required: ['match', 'confidence', 'reason'],
          },
        },
      });

      const result = JSON.parse((response.text || '{}').trim());
      res.json({
        match: Boolean(result.match),
        confidence: Number(result.confidence || 0),
        reason: String(result.reason || 'Face check completed.'),
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5b. Google Maps Platform Config & Places (New) Proxy
  app.get('/api/maps/config', (_req, res) => {
    const key =
      process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ hasKey: Boolean(key), apiKey: key });
  });

  app.post('/api/maps/places', async (req, res) => {
    try {
      const key =
        process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
      if (!key) {
        return res.status(400).json({ error: 'Google Maps API key is not configured.' });
      }
      const { textQuery, latitude, longitude } = (req.body || {}) as {
        textQuery?: string;
        latitude?: number;
        longitude?: number;
      };
      if (!textQuery?.trim()) {
        return res.status(400).json({ error: 'textQuery is required.' });
      }

      const payload: Record<string, unknown> = {
        textQuery: textQuery.trim(),
        maxResultCount: 10,
      };
      if (typeof latitude === 'number' && typeof longitude === 'number') {
        payload.locationBias = {
          circle: {
            center: { latitude, longitude },
            radius: 15000,
          },
        };
      }

      const upstream = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri',
        },
        body: JSON.stringify(payload),
      });

      const data = (await upstream.json()) as {
        places?: Array<{
          id?: string;
          displayName?: { text?: string };
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
          rating?: number;
          userRatingCount?: number;
          googleMapsUri?: string;
        }>;
        error?: { message?: string; status?: string };
      };

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data.error?.message || `Places API error (${upstream.status})`,
        });
      }

      const places = (data.places || []).map((p, idx) => ({
        id: p.id || `place-${idx}`,
        name: p.displayName?.text || 'Unnamed Place',
        address: p.formattedAddress || '',
        lat: p.location?.latitude ?? 0,
        lng: p.location?.longitude ?? 0,
        rating: p.rating,
        userRatingCount: p.userRatingCount,
        mapsUri: p.googleMapsUri,
      }));

      return res.json({ places });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5c. Creative Media Studio Routes (Images, Video/Animation, Lyria Music)
  app.post('/api/media/image', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const { prompt, model, aspectRatio, sourceImageBase64, sourceMimeType } = (req.body || {}) as {
        prompt?: string;
        model?: string;
        aspectRatio?: string;
        sourceImageBase64?: string;
        sourceMimeType?: string;
      };
      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }

      const chosenModel =
        model === 'gemini-3.1-flash-lite-image' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-2.1';

      const input = sourceImageBase64
        ? [
            { type: 'image' as const, data: sourceImageBase64, mime_type: sourceMimeType || 'image/png' },
            { type: 'text' as const, text: prompt.trim() },
          ]
        : prompt.trim();

      const interaction = await (ai.interactions.create as unknown as (args: Record<string, unknown>) => Promise<Record<string, unknown>>)({
        model: chosenModel,
        input,
        response_modalities: ['image', 'text'],
        generation_config: {
          image_config: {
            aspect_ratio: aspectRatio || '1:1',
            image_size: '1K',
          },
        },
      });

      const steps = Array.isArray(interaction.steps)
        ? (interaction.steps as Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string; text?: string }>;
          }>)
        : [];

      let imageBase64 = '';
      let mimeType = 'image/png';
      let caption = '';

      for (const step of steps) {
        if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;
        for (const c of step.content) {
          if (c.type === 'image' && c.data) {
            imageBase64 = c.data;
            mimeType = c.mime_type || 'image/png';
          } else if (c.type === 'text' && c.text) {
            caption = c.text;
          }
        }
      }

      if (!imageBase64) {
        return res.status(502).json({ error: 'No image data returned by model.' });
      }

      return res.json({ imageBase64, mimeType, caption });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/media/video', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const { prompt, aspectRatio, imageBase64, imageMimeType } = (req.body || {}) as {
        prompt?: string;
        aspectRatio?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };
      if (!prompt?.trim() && !imageBase64) {
        return res.status(400).json({ error: 'Prompt or starting image is required.' });
      }

      const input = imageBase64
        ? [
            { type: 'image' as const, data: imageBase64, mime_type: imageMimeType || 'image/png' },
            { type: 'text' as const, text: (prompt || 'Animate smoothly with natural motion.').trim() },
          ]
        : (prompt || '').trim();

      const interaction = await (ai.interactions.create as unknown as (
        args: Record<string, unknown>,
        opts?: Record<string, unknown>
      ) => Promise<Record<string, unknown>>)(
        {
          model: 'gemini-omni-1.2-flash',
          input,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio === '9:16' ? '9:16' : '16:9',
            duration: '6s',
          },
        },
        { timeout: 300_000 }
      );

      const outputVideo = interaction.output_video as { data?: string; mime_type?: string } | undefined;
      if (!outputVideo?.data) {
        return res.status(502).json({ error: 'Video generation returned empty output.' });
      }

      return res.json({
        videoBase64: outputVideo.data,
        mimeType: outputVideo.mime_type || 'video/mp4',
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/media/music', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      }
      const { prompt, model, imageBase64, imageMimeType } = (req.body || {}) as {
        prompt?: string;
        model?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };
      if (!prompt?.trim()) {
        return res.status(400).json({ error: 'Music prompt is required.' });
      }

      const chosenModel =
        model === 'lyria-3-pro-preview' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';

      const parts: Array<Record<string, unknown>> = [{ text: prompt.trim() }];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType || 'image/png',
            data: imageBase64,
          },
        });
      }

      const stream = await ai.models.generateContentStream({
        model: chosenModel,
        contents: [{ role: 'user', parts }],
      });

      const audioBuffers: Buffer[] = [];
      let mimeType = 'audio/mp3';
      let lyrics = '';

      for await (const chunk of stream) {
        const cands = chunk.candidates || [];
        for (const cand of cands) {
          for (const part of cand.content?.parts || []) {
            if (part.inlineData?.data) {
              audioBuffers.push(Buffer.from(part.inlineData.data, 'base64'));
              if (part.inlineData.mimeType) mimeType = part.inlineData.mimeType;
            }
            if (part.text) {
              lyrics += part.text;
            }
          }
        }
      }

      const combined = Buffer.concat(audioBuffers);
      if (combined.length === 0) {
        return res.status(502).json({ error: 'No audio stream returned by Lyria.' });
      }

      return res.json({
        audioBase64: combined.toString('base64'),
        mimeType,
        lyrics: lyrics.trim(),
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. WebSocket Bridges: Gemini Live (/ws/live) + Multi-Device Bridge (/ws/device-bridge)
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
  setupDeviceBridge(app, server, wss, __dirname);

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
    let isClosing = false;
    const heartbeatTimer = setInterval(() => {
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.ping();
        } catch {
          // ignore ping failures
        }
      }
    }, 15000);

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type: 'start' | 'audio' | 'video' | 'text' | 'tool_result' | 'stop';
          appName?: string;
          audio?: string;
          video?: string;
          text?: string;
          personaId?: 'gf' | 'jarvis';
          voiceName?: string;
          systemPrompt?: string;
          personaName?: string;
          personaRole?: string;
          userName?: string;
          autoDelegateLargeTasks?: boolean;
          memories?: Array<{ category: string; content: string }>;
          memoryPaused?: boolean;
          openApps?: string[];
          workspaceFiles?: string[];
          recentHistory?: Array<{ role: string; text: string }>;
          toolResponse?: { id: string; name: string; response: Record<string, unknown> };
        };

        if (msg.type === 'start') {
          if (!process.env.GEMINI_API_KEY) {
            safeSend({ type: 'error', message: 'GEMINI_API_KEY is not configured.' });
            return;
          }

          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore previous session close error
            }
            liveSession = null;
          }

          const systemInstruction = buildSystemInstruction({
            appName: msg.appName,
            personaName: msg.personaName,
            personaRole: msg.personaRole,
            systemPrompt: msg.systemPrompt,
            userName: msg.userName,
            autoDelegateLargeTasks: msg.autoDelegateLargeTasks,
            memories: Array.isArray(msg.memories) ? msg.memories.slice(0, 30) : [],
            memoryPaused: msg.memoryPaused,
            openApps: Array.isArray(msg.openApps) ? msg.openApps.slice(0, 20) : [],
            workspaceFiles: Array.isArray(msg.workspaceFiles) ? msg.workspaceFiles.slice(0, 25) : [],
            recentHistory: Array.isArray(msg.recentHistory) ? msg.recentHistory.slice(-8) : [],
          });

          const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
          const voice = allowedVoices.includes(msg.voiceName || '') ? msg.voiceName! : 'Zephyr';

          const connectLiveWithClient = (client: GoogleGenAI) =>
            new Promise<Awaited<ReturnType<typeof ai.live.connect>>>((resolve, reject) => {
              let settled = false;
              let opened = false;
              let resolvedSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
              let closedBeforeResolve = false;

              client.live
                .connect({
                  model: 'gemini-3.8-live',
                  config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
                    },
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    tools: [{ functionDeclarations: desktopToolDeclarations }],
                    systemInstruction,
                  },
                  callbacks: {
                    onopen: () => {
                      opened = true;
                    },
                    onmessage: (message: LiveServerMessage) => {
                      const content = message.serverContent;
                      if (content?.interrupted) {
                        safeSend({ type: 'interrupted' });
                      }
                      if (content?.inputTranscription?.text) {
                        safeSend({
                          type: 'input_transcript',
                          text: content.inputTranscription.text,
                        });
                      }
                      if (content?.outputTranscription?.text) {
                        safeSend({
                          type: 'output_transcript',
                          text: content.outputTranscription.text,
                        });
                      }
                      for (const part of content?.modelTurn?.parts ?? []) {
                        if (part.inlineData?.data) {
                          safeSend({ type: 'audio', data: part.inlineData.data });
                        }
                      }
                      for (const call of message.toolCall?.functionCalls ?? []) {
                        safeSend({
                          type: 'tool_call',
                          id: call.id,
                          name: call.name,
                          args: call.args || {},
                        });
                      }
                      if (content?.turnComplete) {
                        safeSend({ type: 'turn_complete' });
                      }
                    },
                    onerror: (err) => {
                      const errObj = err as { message?: unknown; error?: unknown; reason?: unknown } | null;
                      const errMsg =
                        err instanceof Error && err.message
                          ? err.message
                          : errObj && typeof errObj.message === 'string' && errObj.message.trim()
                            ? errObj.message.trim()
                            : errObj?.error instanceof Error && errObj.error.message
                              ? errObj.error.message
                              : typeof errObj?.reason === 'string' && errObj.reason.trim()
                                ? errObj.reason.trim()
                                : 'Live session error';
                      if (isClosing) {
                        if (!settled) {
                          settled = true;
                          reject(new Error(errMsg));
                        }
                        return;
                      }
                      if (!opened || !settled) {
                        if (!settled) {
                          settled = true;
                          reject(err instanceof Error ? err : new Error(errMsg));
                        }
                        return;
                      }
                      console.warn('[Live] Gemini session error:', errMsg);
                      safeSend({
                        type: 'error',
                        message: errMsg,
                      });
                    },
                    onclose: (ev?: { code?: number; reason?: string }) => {
                      const closeCode = typeof ev?.code === 'number' ? ev.code : undefined;
                      const closeReason = typeof ev?.reason === 'string' ? ev.reason : '';
                      if (resolvedSession && liveSession === resolvedSession) {
                        liveSession = null;
                      }
                      if (!opened || !settled) {
                        closedBeforeResolve = true;
                        if (!settled) {
                          settled = true;
                          reject(
                            new Error(
                              `Live connection closed before ready${closeCode ? ` (${closeCode}${closeReason ? `: ${closeReason}` : ''})` : ''}`
                            )
                          );
                        }
                        return;
                      }
                      if (!isClosing) {
                        console.warn(
                          `[Live] Upstream Gemini Live closed (code=${closeCode ?? 'n/a'}, reason=${closeReason || 'none'})`
                        );
                        safeSend({
                          type: 'closed',
                          message: closeReason
                            ? `Live session closed (${closeReason}).`
                            : closeCode && closeCode !== 1000
                              ? `Live session disconnected (code ${closeCode}).`
                              : undefined,
                        });
                      }
                    },
                  },
                })
                .then((session) => {
                  resolvedSession = session;
                  if (closedBeforeResolve || isClosing) {
                    try {
                      session.close();
                    } catch {
                      // ignore
                    }
                    if (!settled) {
                      settled = true;
                      reject(new Error('Live connection closed during setup'));
                    }
                    return;
                  }
                  if (!settled) {
                    settled = true;
                    resolve(session);
                  }
                })
                .catch((err) => {
                  if (!settled) {
                    settled = true;
                    reject(err);
                  }
                });
            });

          const elevenLabsJarvisActive =
            msg.personaId === 'jarvis' && Boolean((process.env.ELEVENLABS_API_KEY || '').trim());

          try {
            liveSession = await connectLiveWithClient(ai);
            if (!isClosing && clientWs.readyState === WebSocket.OPEN) {
              safeSend({ type: 'ready', elevenLabsJarvisActive });
            }
          } catch (primaryErr) {
            try {
              await new Promise((r) => setTimeout(r, 250));
              if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;
              liveSession = await connectLiveWithClient(ai);
              if (!isClosing && clientWs.readyState === WebSocket.OPEN) {
                safeSend({ type: 'ready', elevenLabsJarvisActive });
              }
            } catch (retryErr) {
              try {
                const v1alphaLive = new GoogleGenAI({
                  apiKey: process.env.GEMINI_API_KEY,
                  apiVersion: 'v1alpha',
                  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
                });
                liveSession = await connectLiveWithClient(v1alphaLive);
                if (!isClosing && clientWs.readyState === WebSocket.OPEN) {
                  safeSend({ type: 'ready', elevenLabsJarvisActive });
                }
              } catch (fallbackErr) {
                console.warn(
                  '[Live] Falling back to Voice + TTS mode:',
                  primaryErr instanceof Error ? primaryErr.message : primaryErr,
                  retryErr instanceof Error ? retryErr.message : retryErr,
                  fallbackErr instanceof Error ? fallbackErr.message : fallbackErr
                );
                safeSend({
                  type: 'fallback_voice_mode',
                  message: 'Switched to Hands-Free Voice + Gemini TTS mode.',
                });
              }
            }
          }
        } else if (msg.type === 'audio' && !isClosing && liveSession && msg.audio) {
          try {
            liveSession.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } catch {
            // ignore trailing frame while session is closing
          }
        } else if (msg.type === 'video' && !isClosing && liveSession && msg.video) {
          try {
            liveSession.sendRealtimeInput({
              video: { data: msg.video, mimeType: 'image/jpeg' },
            });
          } catch {
            // ignore trailing frame while session is closing
          }
        } else if (msg.type === 'text' && !isClosing && liveSession && msg.text) {
          try {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: msg.text }] }],
              turnComplete: true,
            });
          } catch {
            // ignore if upstream session closed concurrently
          }
        } else if (msg.type === 'tool_result' && !isClosing && liveSession && msg.toolResponse) {
          try {
            liveSession.sendToolResponse({
              functionResponses: [
                {
                  id: msg.toolResponse.id,
                  name: msg.toolResponse.name,
                  response: msg.toolResponse.response,
                },
              ],
            });
          } catch {
            // ignore if upstream session closed concurrently
          }
        } else if (msg.type === 'stop') {
          isClosing = true;
          try {
            liveSession?.close();
          } catch {
            // ignore
          }
          liveSession = null;
        }
      } catch (err) {
        safeSend({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to process live message',
        });
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      clearInterval(heartbeatTimer);
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    });
  });

  // Vite dev middleware or production static build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
        watch: null,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Nova AI server listening on http://localhost:${port}`);
  });
}

startServer();
