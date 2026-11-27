# Nova AI — Windows 10/11 Automation Agent

Run this agent on your Windows 10/11 PC to connect local system controls, app launching, window management, file organization, screenshots, and sleep prevention directly to your Nova AI assistant.

## Setup
```powershell
pip install -r requirements.txt
python nova_windows_agent.py --server wss://YOUR_NOVA_HOST/ws/device-bridge --code NOVA-XXXXXX
```

## Safety
- Sensitive commands (`shutdown_pc`, `restart_pc`, `sleep_pc`, `lock_windows`, `close_app`, `delete_file`, `move_file`) require explicit approval in the Nova AI HUD before executing.
- Press **Esc** at any moment (or click **Emergency Stop** in Nova AI) to immediately halt running keyboard/mouse automation.
