import {
  Product,
  Customer,
  Supplier,
  Invoice,
  Purchase,
  StockMovement,
  PaymentRecord,
  Expense,
  BusinessSettings,
  UserAccount,
  FirebaseUserRole,
  UserPermissions,
  SyncQueueItem,
  ConflictRecord,
} from '../types';
import {
  ROOT_ADMIN_EMAIL,
  ADMIN_PERMISSIONS,
  normalizePermissions,
} from './permissions';
import {
  STORAGE_KEYS,
  getLocal,
  setLocal,
  QueuedCloudDeletion,
} from './db';

export function getDefaultLocalAdmin(): UserAccount {
  const now = new Date().toISOString();
  return {
    uid: 'local_root_admin',
    email: ROOT_ADMIN_EMAIL,
    name: 'Admin',
    role: 'admin',
    isActive: true,
    permissions: structuredClone(ADMIN_PERMISSIONS),
    created_at: now,
    updated_at: now,
    last_login: now,
  };
}

export function getLocalUsersList(): UserAccount[] {
  const list = getLocal<UserAccount[]>(STORAGE_KEYS.CACHED_USERS_LIST, []);
  if (list.length === 0) {
    const admin = getDefaultLocalAdmin();
    setLocal(STORAGE_KEYS.CACHED_USERS_LIST, [admin]);
    return [admin];
  }
  return list.map((u) => ({
    ...u,
    permissions: normalizePermissions(u.role, u.permissions),
  }));
}

export function getAnyCachedAuthUser(): UserAccount | null {
  try {
    const cached = getLocal<UserAccount | null>(STORAGE_KEYS.CACHED_AUTH_USER, null);
    if (cached && cached.uid && cached.email) {
      return {
        ...cached,
        permissions: normalizePermissions(cached.role, cached.permissions),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function setCachedAuthUser(user: UserAccount | null): void {
  if (!user) {
    try {
      localStorage.removeItem(STORAGE_KEYS.CACHED_AUTH_USER);
    } catch {
      // ignore
    }
    return;
  }
  setLocal(STORAGE_KEYS.CACHED_AUTH_USER, user);
}

export async function upsertSyncedLocalUser(
  email: string,
  uid?: string
): Promise<UserAccount> {
  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date().toISOString();
  const users = getLocalUsersList();
  const existingIdx = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
  const existing = existingIdx >= 0 ? users[existingIdx] : null;

  const profile: UserAccount = {
    uid: existing?.uid || uid || 'supabase_admin',
    email: normalizedEmail,
    name: existing?.name || normalizedEmail.split('@')[0] || 'Admin',
    role: existing ? existing.role : 'admin',
    isActive: existing ? existing.isActive : true,
    permissions: existing
      ? normalizePermissions(existing.role, existing.permissions)
      : structuredClone(ADMIN_PERMISSIONS),
    created_at: existing?.created_at || now,
    updated_at: now,
    last_login: now,
  };

  if (existingIdx >= 0) {
    users[existingIdx] = profile;
  } else {
    users.push(profile);
  }
  setLocal(STORAGE_KEYS.CACHED_USERS_LIST, users);
  setCachedAuthUser(profile);
  return profile;
}

export async function createLocalStaffUser(params: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: FirebaseUserRole;
  permissions: UserPermissions;
  adminUid: string;
}): Promise<UserAccount> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const users = getLocalUsersList();
  if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An account with this email already exists on this device.');
  }
  const now = new Date().toISOString();
  const newUser: UserAccount = {
    uid: `local_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    email: normalizedEmail,
    name: params.name.trim(),
    phone: params.phone?.trim(),
    role: params.role,
    isActive: true,
    permissions: normalizePermissions(params.role, params.permissions),
    created_by: params.adminUid,
    created_at: now,
    updated_at: now,
  };
  const nextUsers = [...users, newUser];
  setLocal(STORAGE_KEYS.CACHED_USERS_LIST, nextUsers);
  return newUser;
}

export async function updateLocalStaffUser(
  uid: string,
  updates: Partial<Pick<UserAccount, 'name' | 'phone' | 'role' | 'isActive' | 'permissions'>>
): Promise<UserAccount[]> {
  const users = getLocalUsersList();
  const now = new Date().toISOString();
  const nextUsers = users.map((u) => {
    if (u.uid !== uid) return u;
    const nextRole = updates.role ?? u.role;
    return {
      ...u,
      ...updates,
      role: nextRole,
      permissions: normalizePermissions(nextRole, updates.permissions ?? u.permissions),
      updated_at: now,
    };
  });
  setLocal(STORAGE_KEYS.CACHED_USERS_LIST, nextUsers);
  return nextUsers;
}

export async function deleteLocalStaffUser(uid: string): Promise<UserAccount[]> {
  const users = getLocalUsersList();
  const nextUsers = users.filter((u) => u.uid !== uid);
  setLocal(STORAGE_KEYS.CACHED_USERS_LIST, nextUsers);
  return nextUsers;
}

export function signOutLocalSession(): void {
  // Keep cached auth user for offline PIN re-unlock? Clear active session flag only.
  setCachedAuthUser(null);
}

/**
 * Last-Write-Wins + Version Conflict Resolver for record merges
 */
export function resolveRecordConflict<
  T extends {
    id: string;
    version?: number;
    updated_at?: string;
    created_at?: string;
    date?: string;
    timestamp?: string;
  }
>(
  collectionName: string,
  localItem: T,
  remoteItem: T
): { chosen: T; conflict: ConflictRecord | null } {
  const localVersion = localItem.version || 1;
  const remoteVersion = remoteItem.version || 1;

  const getTime = (item: T) => {
    const raw = item.updated_at || item.date || item.timestamp || item.created_at || '';
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const localTime = getTime(localItem);
  const remoteTime = getTime(remoteItem);

  const sameVersion = localVersion === remoteVersion;
  const sameTime = localTime === remoteTime;

  if (sameVersion && sameTime) {
    return { chosen: localItem, conflict: null };
  }

  let winner: 'local' | 'cloud' = 'local';
  let chosen: T = localItem;

  if (remoteVersion > localVersion) {
    winner = 'cloud';
    chosen = remoteItem;
  } else if (localVersion > remoteVersion) {
    winner = 'local';
    chosen = localItem;
  } else if (remoteTime > localTime) {
    winner = 'cloud';
    chosen = remoteItem;
  }

  const conflict: ConflictRecord = {
    id: `cnf_${collectionName}_${localItem.id}_${Date.now()}`,
    collection: collectionName,
    docId: localItem.id,
    localVersion,
    cloudVersion: remoteVersion,
    localUpdatedAt: localItem.updated_at || localItem.created_at || '',
    cloudUpdatedAt: remoteItem.updated_at || remoteItem.created_at || '',
    winner,
    resolvedAt: new Date().toISOString(),
  };

  return { chosen, conflict };
}

/**
 * Local-only stubs (cloud backend removed).
 */
export async function flushLocalSyncQueueStub(
  _queue: SyncQueueItem[]
): Promise<{ successCount: number; failedOps: Array<{ op_id: string; error: string }> }> {
  return { successCount: 0, failedOps: [] };
}

export async function pushStoreLocalStub(_payload: {
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  invoices: Invoice[];
  purchases: Purchase[];
  stockMovements: StockMovement[];
  payments: PaymentRecord[];
  expenses: Expense[];
  categories: string[];
  units?: string[];
  settings: BusinessSettings;
  deletedRefs?: QueuedCloudDeletion[];
}): Promise<{ success: boolean; message: string; syncedAt: string }> {
  return {
    success: false,
    message: 'Cloud sync is disabled. All data is stored locally in SQLite.',
    syncedAt: new Date().toISOString(),
  };
}

export async function pullStoreLocalStub(): Promise<{
  success: boolean;
  message: string;
  data?: undefined;
}> {
  return {
    success: false,
    message: 'Cloud sync is disabled. No remote project is connected.',
  };
}
