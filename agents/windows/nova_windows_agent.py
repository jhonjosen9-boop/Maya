"""
Nova AI — Windows 10/11 Authorized Automation & Telemetry Agent
Connects via WebSocket to /ws/device-bridge using your pairing code from Nova AI Settings.
Includes:
- Sleep Prevention (SetThreadExecutionState)
- App launch / close / minimize / maximize / switch / search
- System telemetry (CPU, RAM, disk, battery, Wi-Fi, running apps)
- System power, volume, mute, brightness controls
- Safe file & folder management & organization
- Screenshot capture, website launch, keyboard/mouse automation, clipboard
- Global Esc Emergency Stop listener
"""

import argparse
import asyncio
import base64
import ctypes
import io
import json
import os
import shutil
import socket
import subprocess
import time
import webbrowser
from pathlib import Path
from typing import Any, Dict, List

import psutil
import websockets

try:
    import pyautogui
except Exception:
    pyautogui = None

try:
    import pygetwindow as gw
except Exception:
    gw = None

try:
    import pyperclip
except Exception:
    pyperclip = None

try:
    import screen_brightness_control as sbc
except Exception:
    sbc = None

try:
    from PIL import ImageGrab
except Exception:
    ImageGrab = None

try:
    from pynput import keyboard as pynput_keyboard
except Exception:
    pynput_keyboard = None


ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001
ES_DISPLAY_REQUIRED = 0x00000002

USER_HOME = Path.home().resolve()
EMERGENCY_STOP_EVENT = False
KEEP_AWAKE_ACTIVE = False


def set_windows_keep_awake(enabled: bool) -> bool:
    global KEEP_AWAKE_ACTIVE
    KEEP_AWAKE_ACTIVE = enabled
    if os.name != "nt":
        return enabled
    try:
        flags = (
            ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
            if enabled
            else ES_CONTINUOUS
        )
        ctypes.windll.kernel32.SetThreadExecutionState(flags)
    except Exception:
        pass
    return KEEP_AWAKE_ACTIVE


def get_wifi_ssid() -> str:
    if os.name != "nt":
        return "Ethernet / Host"
    try:
        out = subprocess.check_output(
            ["netsh", "wlan", "show", "interfaces"],
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=3,
        )
        for line in out.splitlines():
            if "SSID" in line and "BSSID" not in line and ":" in line:
                return line.split(":", 1)[1].strip() or "Connected"
    except Exception:
        pass
    return "Disconnected"


def get_running_windows() -> List[str]:
    if gw:
        try:
            titles = [w.title.strip() for w in gw.getAllWindows() if w.title and w.title.strip()]
            return list(dict.fromkeys(titles))[:25]
        except Exception:
            pass
    names = []
    for p in psutil.process_iter(["name"]):
        try:
            n = p.info.get("name")
            if n and n not in names:
                names.append(n)
        except Exception:
            continue
    return names[:25]


def collect_telemetry() -> Dict[str, Any]:
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage(str(USER_HOME.anchor or "/"))
    bat = psutil.sensors_battery() if hasattr(psutil, "sensors_battery") else None
    bright = None
    if sbc:
        try:
            vals = sbc.get_brightness(display=0)
            bright = vals[0] if isinstance(vals, list) and vals else vals
        except Exception:
            bright = None

    active_title = ""
    if gw:
        try:
            win = gw.getActiveWindow()
            active_title = win.title if win else ""
        except Exception:
            active_title = ""

    return {
        "cpuPercent": round(psutil.cpu_percent(interval=0.1), 1),
        "ramUsedGb": round(mem.used / (1024**3), 1),
        "ramTotalGb": round(mem.total / (1024**3), 1),
        "diskFreeGb": round(disk.free / (1024**3), 1),
        "diskTotalGb": round(disk.total / (1024**3), 1),
        "batteryPercent": round(bat.percent) if bat else 100,
        "batteryCharging": bool(bat.power_plugged) if bat else True,
        "wifiSsid": get_wifi_ssid(),
        "networkOnline": True,
        "brightness": bright,
        "keepAwake": KEEP_AWAKE_ACTIVE,
        "activeWindow": active_title,
        "runningApps": get_running_windows(),
        "deviceModel": socket.gethostname(),
    }


def resolve_safe_path(raw_path: str) -> Path:
    p = Path(raw_path).expanduser()
    if not p.is_absolute():
        p = USER_HOME / p
    resolved = p.resolve()
    if resolved != USER_HOME and USER_HOME not in resolved.parents:
        raise PermissionError("Path access restricted outside user home directory.")
    return resolved


def find_start_menu_app(query: str) -> str:
    q = query.lower().strip()
    aliases = {
        "chrome": "chrome.exe",
        "google chrome": "chrome.exe",
        "notepad": "notepad.exe",
        "calculator": "calc.exe",
        "calc": "calc.exe",
        "paint": "mspaint.exe",
        "explorer": "explorer.exe",
        "terminal": "wt.exe",
        "cmd": "cmd.exe",
        "powershell": "powershell.exe",
        "vs code": "code",
        "vscode": "code",
        "spotify": "spotify.exe",
        "obs": "obs64.exe",
    }
    if q in aliases:
        return aliases[q]
    start_dirs = [
        Path(os.environ.get("PROGRAMDATA", "")) / "Microsoft/Windows/Start Menu/Programs",
        Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs",
    ]
    for base in start_dirs:
        if base.exists():
            for lnk in base.rglob("*.lnk"):
                if q in lnk.stem.lower():
                    return str(lnk)
    return query


def execute_command(command: str, args: Dict[str, Any]) -> Dict[str, Any]:
    global EMERGENCY_STOP_EVENT
    if EMERGENCY_STOP_EVENT:
        return {"ok": False, "error": "Automation halted by Emergency Stop (Esc)."}

    val = str(args.get("value") or args.get("appName") or args.get("path") or "").strip()

    if command == "get_stats":
        return {"ok": True, "message": "Collected live Windows telemetry", "result": collect_telemetry()}

    if command == "keep_awake":
        enabled = args.get("enabled")
        if enabled is None:
            enabled = not KEEP_AWAKE_ACTIVE
        state = set_windows_keep_awake(bool(enabled))
        return {"ok": True, "message": f"Keep Awake {'enabled' if state else 'disabled'}", "result": {"keepAwake": state}}

    if command == "open_app":
        target = find_start_menu_app(val)
        if os.name == "nt":
            os.startfile(target)  # type: ignore[attr-defined]
        else:
            subprocess.Popen([target])
        return {"ok": True, "message": f"Launched {val}"}

    if command == "close_app":
        closed = 0
        for p in psutil.process_iter(["name"]):
            try:
                if val.lower() in (p.info.get("name") or "").lower():
                    p.terminate()
                    closed += 1
            except Exception:
                continue
        return {"ok": True, "message": f"Closed {closed} process(es) matching {val}"}

    if command in ("minimize_window", "maximize_window", "switch_app") and gw:
        matches = [w for w in gw.getAllWindows() if val.lower() in w.title.lower()] if val else [gw.getActiveWindow()]
        win = matches[0] if matches and matches[0] else None
        if not win:
            return {"ok": False, "error": f"Window matching '{val}' not found."}
        if command == "minimize_window":
            win.minimize()
        elif command == "maximize_window":
            win.maximize()
        else:
            win.activate()
        return {"ok": True, "message": f"{command} applied to {win.title}"}

    if command == "open_website":
        url = val if val.startswith(("http://", "https://")) else f"https://{val}"
        webbrowser.open(url)
        return {"ok": True, "message": f"Opened {url}"}

    if command == "screenshot" and ImageGrab:
        img = ImageGrab.grab()
        img.thumbnail((1280, 720))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return {
            "ok": True,
            "message": "Captured desktop screenshot",
            "screenshotBase64": f"data:image/png;base64,{b64}",
        }

    if command == "volume_set" and pyautogui:
        # Step volume via Windows media keys or target level
        key = "volumeup" if int(float(val or 50)) >= 50 else "volumedown"
        for _ in range(3):
            pyautogui.press(key)
        return {"ok": True, "message": f"Adjusted volume ({val})"}

    if command == "mute_toggle" and pyautogui:
        pyautogui.press("volumemute")
        return {"ok": True, "message": "Toggled audio mute"}

    if command == "brightness_set" and sbc:
        level = max(5, min(100, int(float(val or 70))))
        sbc.set_brightness(level)
        return {"ok": True, "message": f"Brightness set to {level}%"}

    if command == "lock_windows" and os.name == "nt":
        ctypes.windll.user32.LockWorkStation()
        return {"ok": True, "message": "Windows locked"}

    if command == "sleep_pc" and os.name == "nt":
        subprocess.Popen(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"])
        return {"ok": True, "message": "PC entering sleep"}

    if command == "restart_pc" and os.name == "nt":
        subprocess.Popen(["shutdown", "/r", "/t", "5"])
        return {"ok": True, "message": "Restarting Windows in 5 seconds"}

    if command == "shutdown_pc" and os.name == "nt":
        subprocess.Popen(["shutdown", "/s", "/t", "5"])
        return {"ok": True, "message": "Shutting down Windows in 5 seconds"}

    if command == "type_text" and pyautogui:
        pyautogui.write(val, interval=0.02)
        return {"ok": True, "message": f"Typed {len(val)} characters"}

    if command == "scroll" and pyautogui:
        amount = int(float(args.get("amount") or (-400 if "down" in val.lower() else 400)))
        pyautogui.scroll(amount)
        return {"ok": True, "message": f"Scrolled {amount}"}

    if command == "shortcut" and pyautogui:
        keys = [k.strip().lower() for k in val.split("+") if k.strip()]
        if keys:
            pyautogui.hotkey(*keys)
        return {"ok": True, "message": f"Executed shortcut {val}"}

    if command == "clipboard_get" and pyperclip:
        return {"ok": True, "message": "Clipboard read", "result": {"text": pyperclip.paste()}}

    if command == "clipboard_set" and pyperclip:
        pyperclip.copy(val)
        return {"ok": True, "message": "Updated clipboard"}

    # Safe File Management inside User Home
    if command == "create_folder":
        target = resolve_safe_path(val or "NovaFolder")
        target.mkdir(parents=True, exist_ok=True)
        return {"ok": True, "message": f"Created folder {target}"}

    if command == "create_file":
        target = resolve_safe_path(val or "nova_note.txt")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(str(args.get("content") or ""), encoding="utf-8")
        return {"ok": True, "message": f"Created file {target}"}

    if command == "search_files":
        base = resolve_safe_path(str(args.get("root") or "Desktop"))
        hits = []
        if base.exists():
            for item in base.rglob(f"*{val}*"):
                hits.append(str(item))
                if len(hits) >= 25:
                    break
        return {"ok": True, "message": f"Found {len(hits)} item(s)", "result": {"matches": hits}}

    if command == "rename_file":
        src = resolve_safe_path(str(args.get("src") or val))
        dst = src.with_name(str(args.get("newName") or f"renamed_{src.name}"))
        src.rename(dst)
        return {"ok": True, "message": f"Renamed to {dst.name}"}

    if command == "copy_file":
        src = resolve_safe_path(str(args.get("src") or val))
        dst = resolve_safe_path(str(args.get("dst") or str(src.parent / f"copy_{src.name}")))
        shutil.copy2(src, dst)
        return {"ok": True, "message": f"Copied to {dst}"}

    if command == "move_file":
        src = resolve_safe_path(str(args.get("src") or val))
        dst = resolve_safe_path(str(args.get("dst") or str(src)))
        shutil.move(str(src), str(dst))
        return {"ok": True, "message": f"Moved to {dst}"}

    if command == "open_file":
        target = resolve_safe_path(val)
        if os.name == "nt":
            os.startfile(str(target))  # type: ignore[attr-defined]
        return {"ok": True, "message": f"Opened {target.name}"}

    if command == "organize_folder":
        folder = resolve_safe_path(val or "Downloads")
        moved = 0
        categories = {
            "Images": {".png", ".jpg", ".jpeg", ".webp", ".gif"},
            "Documents": {".pdf", ".docx", ".txt", ".xlsx", ".pptx"},
            "Archives": {".zip", ".rar", ".7z"},
            "Media": {".mp3", ".mp4", ".wav", ".mkv"},
        }
        for item in folder.iterdir():
            if item.is_file():
                ext = item.suffix.lower()
                for cat, exts in categories.items():
                    if ext in exts:
                        dest_dir = folder / cat
                        dest_dir.mkdir(exist_ok=True)
                        shutil.move(str(item), str(dest_dir / item.name))
                        moved += 1
                        break
        return {"ok": True, "message": f"Organized {moved} file(s) inside {folder.name}"}

    return {"ok": False, "error": f"Command '{command}' unavailable or missing optional package."}


async def run_agent(server_ws_url: str, pairing_code: str, device_name: str):
    global EMERGENCY_STOP_EVENT
    device_id = f"win-{socket.gethostname().lower()}"
    capabilities = [
        "open_app", "close_app", "minimize_window", "maximize_window", "switch_app",
        "shutdown_pc", "restart_pc", "sleep_pc", "lock_windows", "volume_set", "mute_toggle",
        "brightness_set", "screenshot", "keep_awake", "type_text", "scroll", "shortcut",
        "open_website", "create_folder", "create_file", "search_files", "rename_file",
        "copy_file", "move_file", "open_file", "organize_folder", "get_stats",
    ]

    while True:
        try:
            async with websockets.connect(server_ws_url) as ws:
                await ws.send(json.dumps({
                    "type": "register_agent",
                    "pairingCode": pairing_code.strip().upper(),
                    "deviceId": device_id,
                    "name": device_name,
                    "platform": "windows",
                    "capabilities": capabilities,
                    "telemetry": collect_telemetry(),
                }))
                print(f"[Nova Windows Agent] Connected to {server_ws_url} as {device_name}")

                async def telemetry_loop():
                    while True:
                        await asyncio.sleep(5)
                        await ws.send(json.dumps({
                            "type": "telemetry",
                            "deviceId": device_id,
                            "telemetry": collect_telemetry(),
                        }))

                tel_task = asyncio.create_task(telemetry_loop())
                try:
                    async for raw in ws:
                        msg = json.loads(raw)
                        mtype = msg.get("type")
                        if mtype == "auth_error":
                            print("[Nova Windows Agent] Auth error:", msg.get("error"))
                            return
                        if mtype == "emergency_stop":
                            EMERGENCY_STOP_EVENT = True
                            print("[Nova Windows Agent] EMERGENCY STOP received! Automation paused.")
                            time.sleep(2)
                            EMERGENCY_STOP_EVENT = False
                        elif mtype == "execute_command":
                            cmd = str(msg.get("command", ""))
                            args = msg.get("args") or {}
                            try:
                                res = execute_command(cmd, args)
                            except Exception as exc:
                                res = {"ok": False, "error": str(exc)}
                            await ws.send(json.dumps({
                                "type": "command_result",
                                "requestId": msg.get("requestId"),
                                "deviceId": device_id,
                                "platform": "windows",
                                "command": cmd,
                                **res,
                            }))
                finally:
                    tel_task.cancel()
        except Exception as err:
            print(f"[Nova Windows Agent] Reconnecting in 4s ({err})...")
            await asyncio.sleep(4)


def start_esc_listener():
    if not pynput_keyboard:
        return
    def on_press(key):
        global EMERGENCY_STOP_EVENT
        if key == pynput_keyboard.Key.esc:
            EMERGENCY_STOP_EVENT = True
    listener = pynput_keyboard.Listener(on_press=on_press)
    listener.daemon = True
    listener.start()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Nova AI Windows Automation Agent")
    parser.add_argument("--server", required=True, help="WebSocket URL, e.g. wss://your-host/ws/device-bridge")
    parser.add_argument("--code", required=True, help="Pairing code from Nova AI Devices & Security")
    parser.add_argument("--name", default=f"{socket.gethostname()} Windows PC")
    args = parser.parse_args()

    start_esc_listener()
    asyncio.run(run_agent(args.server, args.code, args.name))
