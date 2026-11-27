export interface LiveSystemStats {
  cores: number;
  memoryGb: string;
  online: boolean;
  networkType: string;
  batteryLevel: string;
  batteryCharging: string;
  platform: string;
  viewport: string;
}

interface NavigatorWithExtras extends Navigator {
  deviceMemory?: number;
  connection?: { effectiveType?: string; downlink?: number };
  getBattery?: () => Promise<{ level: number; charging: boolean }>;
}

export async function readLiveSystemStats(): Promise<LiveSystemStats> {
  const nav = navigator as NavigatorWithExtras;
  let batteryLevel = 'Desktop AC';
  let batteryCharging = 'Power Connected';

  if (typeof nav.getBattery === 'function') {
    try {
      const bat = await nav.getBattery();
      batteryLevel = `${Math.round(bat.level * 100)}%`;
      batteryCharging = bat.charging ? 'Charging' : 'On Battery';
    } catch {
      // ignore unsupported battery permission
    }
  }

  const net = nav.connection?.effectiveType
    ? `${nav.connection.effectiveType.toUpperCase()}${nav.connection.downlink ? ` · ${nav.connection.downlink} Mbps` : ''}`
    : nav.onLine
      ? 'Connected'
      : 'Offline';

  return {
    cores: nav.hardwareConcurrency || 4,
    memoryGb: nav.deviceMemory ? `${nav.deviceMemory} GB` : '8+ GB',
    online: nav.onLine,
    networkType: net,
    batteryLevel,
    batteryCharging,
    platform: nav.platform || 'Desktop Browser',
    viewport: `${window.innerWidth}×${window.innerHeight}`,
  };
}
