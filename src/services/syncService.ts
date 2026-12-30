import { StorageService } from './storage';

export interface DeviceInfo {
  id: string;
  name: string;
  type: 'desktop' | 'tablet' | 'mobile';
  lastSeen: string;
  operatorName?: string;
}

export interface SyncPayload {
  version: number;
  updatedAt: string;
  deviceId: string;
  deviceName: string;
  data: {
    products: any[];
    categories: string[];
    invoices: any[];
    certificates: any[];
    workshopOrders: any[];
    workshops: any[];
    workshopEmployees: any[];
    workshopAdvances: any[];
    employeePayments: any[];
    customers: any[];
    purchaseOrders: any[];
    purchaseReturns: any[];
    expenses: any[];
    payouts: any[];
    customerGreetings: any[];
    promotions: any[];
    gemUnits: any[];
    backupLogs: any[];
    settings: any;
    users: any[];
  };
}

const SYNC_STORAGE_KEYS = {
  DEVICE_ID: 'wcs_device_id',
  DEVICE_NAME: 'wcs_device_name',
  LAST_SYNC_TIME: 'wcs_last_sync_time',
};

// Generate or retrieve unique device ID
export function getDeviceId(): string {
  let id = localStorage.getItem(SYNC_STORAGE_KEYS.DEVICE_ID);
  if (!id) {
    const type = /Mobi|Android/i.test(navigator.userAgent)
      ? 'phone'
      : /iPad|Tablet/i.test(navigator.userAgent)
      ? 'tablet'
      : 'pc';
    id = `${type}-${Math.random().toString(36).substring(2, 7)}`;
    localStorage.setItem(SYNC_STORAGE_KEYS.DEVICE_ID, id);
  }
  return id;
}

// Get or set human friendly device label (e.g. Counter 1, Workshop Tablet)
export function getDeviceName(): string {
  let name = localStorage.getItem(SYNC_STORAGE_KEYS.DEVICE_NAME);
  if (!name) {
    const isMobile = /Mobi|Android/i.test(navigator.userAgent);
    const isTablet = /iPad|Tablet/i.test(navigator.userAgent);
    name = isMobile ? 'Mobile Phone' : isTablet ? 'Workshop Tablet' : 'Windows Offline PC';
    localStorage.setItem(SYNC_STORAGE_KEYS.DEVICE_NAME, name);
  }
  return name;
}

export function setDeviceName(name: string): void {
  localStorage.setItem(SYNC_STORAGE_KEYS.DEVICE_NAME, name);
}

// Broadcast channel for multi-tab zero latency sync
let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    broadcastChannel = new BroadcastChannel('wcs_multidevice_bus');
  }
} catch {
  // BroadcastChannel fallback
}

let syncListeners: (() => void)[] = [];
let isSyncing = false;
let lastServerTimestamp = 0;

export function buildFullSyncPayload(): SyncPayload {
  const deviceId = getDeviceId();
  const deviceName = getDeviceName();

  return {
    version: Date.now(),
    updatedAt: new Date().toISOString(),
    deviceId,
    deviceName,
    data: {
      products: StorageService.getProducts(),
      categories: StorageService.getProductCategories(),
      invoices: StorageService.getInvoices(),
      certificates: StorageService.getCertificates(),
      workshopOrders: StorageService.getWorkshopOrders(),
      workshops: StorageService.getWorkshops(),
      workshopEmployees: StorageService.getWorkshopEmployees(),
      workshopAdvances: StorageService.getWorkshopAdvances(),
      employeePayments: StorageService.getEmployeePayments(),
      customers: StorageService.getCustomers(),
      purchaseOrders: StorageService.getPurchaseOrders(),
      purchaseReturns: StorageService.getPurchaseReturns(),
      expenses: StorageService.getExpenses(),
      payouts: StorageService.getPayouts(),
      customerGreetings: StorageService.getCustomerGreetings(),
      promotions: StorageService.getPromotions(),
      gemUnits: StorageService.getGemUnits(),
      backupLogs: StorageService.getBackupLogs(),
      settings: StorageService.getSettings(),
      users: StorageService.getUsers(),
    },
  };
}

export const MultiDeviceSyncService = {
  subscribe: (listener: () => void) => {
    syncListeners.push(listener);
    return () => {
      syncListeners = syncListeners.filter((l) => l !== listener);
    };
  },

  notifyListeners: () => {
    syncListeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error('Error notifying sync listener:', err);
      }
    });
  },

  // Push full local state to local MySQL / disk server and other tabs
  pushLocalToServer: async (): Promise<boolean> => {
    if (isSyncing) return false;
    try {
      isSyncing = true;
      const payload = buildFullSyncPayload();

      if (broadcastChannel) {
        broadcastChannel.postMessage({
          type: 'SYNC_PUSH',
          timestamp: payload.version,
          deviceId: payload.deviceId,
        });
      }

      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        localStorage.setItem(SYNC_STORAGE_KEYS.LAST_SYNC_TIME, new Date().toLocaleTimeString());
        lastServerTimestamp = payload.version;
        return true;
      }
      return false;
    } catch {
      // Even if server is temporarily unreachable, local changes remain in localStorage
      return false;
    } finally {
      isSyncing = false;
    }
  },

  // Pull latest state from MySQL / local disk server
  pullFromServer: async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/sync', { cache: 'no-store' });
      if (!res.ok) return false;

      const remoteData: SyncPayload = await res.json();
      if (!remoteData || !remoteData.data || !remoteData.version) {
        // Initialize MySQL / disk store with current data on first boot
        await MultiDeviceSyncService.pushLocalToServer();
        return true;
      }

      if (remoteData.version > lastServerTimestamp) {
        lastServerTimestamp = remoteData.version;
        const win = window as unknown as { __wcsSuppressSyncEvent?: boolean };
        win.__wcsSuppressSyncEvent = true;

        try {
          const d = remoteData.data;
          if (Array.isArray(d.products)) StorageService.saveProducts(d.products);
          if (Array.isArray(d.categories)) StorageService.saveProductCategories(d.categories);
          if (Array.isArray(d.invoices)) StorageService.saveInvoices(d.invoices);
          if (Array.isArray(d.certificates)) StorageService.saveCertificates(d.certificates);
          if (Array.isArray(d.workshopOrders)) StorageService.saveWorkshopOrders(d.workshopOrders);
          if (Array.isArray(d.workshops)) StorageService.saveWorkshops(d.workshops);
          if (Array.isArray(d.workshopEmployees))
            StorageService.saveWorkshopEmployees(d.workshopEmployees);
          if (Array.isArray(d.workshopAdvances))
            StorageService.saveWorkshopAdvances(d.workshopAdvances);
          if (Array.isArray(d.employeePayments))
            StorageService.saveEmployeePayments(d.employeePayments);
          if (Array.isArray(d.customers)) StorageService.saveCustomers(d.customers);
          if (Array.isArray(d.purchaseOrders)) StorageService.savePurchaseOrders(d.purchaseOrders);
          if (Array.isArray(d.purchaseReturns))
            StorageService.savePurchaseReturns(d.purchaseReturns);
          if (Array.isArray(d.expenses)) StorageService.saveExpenses(d.expenses);
          if (Array.isArray(d.payouts)) StorageService.savePayouts(d.payouts);
          if (Array.isArray(d.customerGreetings))
            StorageService.saveCustomerGreetings(d.customerGreetings);
          if (Array.isArray(d.promotions)) StorageService.savePromotions(d.promotions);
          if (Array.isArray(d.gemUnits)) StorageService.saveGemUnits(d.gemUnits);
          if (Array.isArray(d.backupLogs)) StorageService.saveBackupLogs(d.backupLogs);
          if (Array.isArray(d.users)) StorageService.saveUsers(d.users);
          if (d.settings) StorageService.saveSettings(d.settings);
        } finally {
          win.__wcsSuppressSyncEvent = false;
        }

        localStorage.setItem(SYNC_STORAGE_KEYS.LAST_SYNC_TIME, new Date().toLocaleTimeString());
        MultiDeviceSyncService.notifyListeners();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  // Initialize heartbeat background polling + instant mutation persistence to MySQL
  startAutoSync: (intervalMs = 6000) => {
    MultiDeviceSyncService.pullFromServer();

    if (broadcastChannel) {
      broadcastChannel.onmessage = (event) => {
        if (event.data?.type === 'SYNC_PUSH') {
          MultiDeviceSyncService.notifyListeners();
        }
      };
    }

    let pushDebounce: ReturnType<typeof setTimeout> | null = null;
    const handleLocalMutation = () => {
      if (pushDebounce) clearTimeout(pushDebounce);
      pushDebounce = setTimeout(() => {
        MultiDeviceSyncService.pushLocalToServer();
      }, 350);
    };
    window.addEventListener('wcs:local-mutation', handleLocalMutation);

    const timer = setInterval(() => {
      MultiDeviceSyncService.pullFromServer();
    }, intervalMs);

    const handleOnline = () => {
      MultiDeviceSyncService.pullFromServer();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      clearInterval(timer);
      if (pushDebounce) clearTimeout(pushDebounce);
      window.removeEventListener('wcs:local-mutation', handleLocalMutation);
      window.removeEventListener('online', handleOnline);
    };
  },
};
