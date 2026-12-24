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
  SyncLog,
} from '../types';
import {
  isSqliteReady,
  replaceCollectionInSqlite,
  setKvInSqlite,
  SqliteCollectionName,
} from './sqlite';

const STORAGE_KEYS = {
  PRODUCTS: 'bm_products_v1',
  CUSTOMERS: 'bm_customers_v1',
  SUPPLIERS: 'bm_suppliers_v1',
  INVOICES: 'bm_invoices_v1',
  PURCHASES: 'bm_purchases_v1',
  STOCK_MOVEMENTS: 'bm_stock_movements_v1',
  PAYMENTS: 'bm_payments_v1',
  EXPENSES: 'bm_expenses_v1',
  SETTINGS: 'bm_settings_v1',
  SYNC_LOGS: 'bm_sync_logs_v1',
  CATEGORIES: 'bm_categories_v1',
  UNITS: 'bm_units_v1',
  HAS_USER_DATA: 'bm_has_user_data_v1',
  PENDING_CLOUD_SYNC: 'bm_pending_cloud_sync_v1',
  CACHED_AUTH_USER: 'bm_cached_auth_user_v1',
  CACHED_USERS_LIST: 'bm_cached_users_list_v1',
  DELETED_CLOUD_QUEUE: 'bm_deleted_cloud_queue_v1',
};

const DATA_MIRROR_KEYS = [
  STORAGE_KEYS.PRODUCTS,
  STORAGE_KEYS.CUSTOMERS,
  STORAGE_KEYS.SUPPLIERS,
  STORAGE_KEYS.INVOICES,
  STORAGE_KEYS.PURCHASES,
  STORAGE_KEYS.STOCK_MOVEMENTS,
  STORAGE_KEYS.PAYMENTS,
  STORAGE_KEYS.EXPENSES,
  STORAGE_KEYS.SETTINGS,
  STORAGE_KEYS.SYNC_LOGS,
  STORAGE_KEYS.CATEGORIES,
  STORAGE_KEYS.UNITS,
  STORAGE_KEYS.HAS_USER_DATA,
  STORAGE_KEYS.PENDING_CLOUD_SYNC,
  STORAGE_KEYS.CACHED_AUTH_USER,
  STORAGE_KEYS.CACHED_USERS_LIST,
  STORAGE_KEYS.DELETED_CLOUD_QUEUE,
];

const IDB_NAME = 'BusinessMindMirrorDB';
const IDB_STORE = 'kv_backup';

function openMirrorDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function mirrorToIndexedDB(key: string, jsonValue: string): void {
  openMirrorDB()
    .then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(jsonValue, key);
      } catch {
        // Ignore IndexedDB quota/availability errors
      }
    })
    .catch(() => {});
}

export async function hydrateLocalStorageFromIndexedDB(): Promise<void> {
  const db = await openMirrorDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      let remaining = DATA_MIRROR_KEYS.length;
      if (remaining === 0) {
        resolve();
        return;
      }

      for (const key of DATA_MIRROR_KEYS) {
        const existing = localStorage.getItem(key);
        const req = store.get(key);
        req.onsuccess = () => {
          try {
            if (!existing && typeof req.result === 'string' && req.result.length > 0) {
              localStorage.setItem(key, req.result);
            }
          } catch {
            // ignore
          }
          remaining -= 1;
          if (remaining === 0) resolve();
        };
        req.onerror = () => {
          remaining -= 1;
          if (remaining === 0) resolve();
        };
      }
    } catch {
      resolve();
    }
  });
}

export const INITIAL_CATEGORIES: string[] = [
  'Grains & Rice',
  'Edible Oils',
  'Pulses & Lentils',
  'Beverages',
  'Flour & Bakery',
  'Spices & Seasoning',
  'Dairy & Eggs',
  'Snacks & Confectionery',
  'Personal Care',
  'Household & Cleaning',
  'General Grocery',
];

export const INITIAL_UNITS: string[] = [
  'kg',
  'g',
  'L',
  'ml',
  'pcs',
  'dozen',
  'box',
  'packet',
  'ft',
  'in',
  'm',
  'yard',
];

export const DEFAULT_TEXT_SIZES = {
  product_name: 14,
  product_category: 11,
  price: 12,
  weight: 11,
};

export const DEFAULT_SETTINGS: BusinessSettings = {
  business_id: 'biz_default_01',
  business_name: 'Business Mind Superstore',
  owner_name: 'Abdullah Al Mamun',
  phone: '+880 1712-345678',
  email: 'businessmind.retail@gmail.com',
  address: 'Shop #12, Ground Floor, City Center Supermarket, Dhaka, Bangladesh',
  logo_url: '',
  currency: '৳',
  tax_rate: 5,
  invoice_prefix: 'BM-',
  invoice_footer: 'Thank you for shopping with us! Please come again.',
  low_stock_threshold: 15,
  allow_negative_stock: false,
  language: 'en',
  theme: 'dark',
  text_sizes: { ...DEFAULT_TEXT_SIZES },
  auto_sync: true,
  last_sync_time: new Date().toISOString(),
};

const LEGACY_DEFAULT_PRODUCT_IDS = new Set([
  'prod_rice_01',
  'prod_oil_02',
  'prod_dal_03',
  'prod_tea_04',
  'prod_flour_05',
]);
const DEFAULT_PRODUCTS_PURGED_KEY = 'bm_default_products_purged_v1';

export const INITIAL_PRODUCTS: Product[] = [];


export const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: 'cust_01',
    business_id: 'biz_default_01',
    name: 'Rahim Chowdhury',
    phone: '01819-234567',
    email: 'rahim.chowdhury@gmail.com',
    address: 'House 42, Road 7, Dhanmondi, Dhaka',
    code: 'CUST-101',
    opening_balance: 500,
    notes: 'Regular credit customer, clears dues bi-weekly.',
    total_purchases: 8450,
    total_paid: 6950,
    outstanding_due: 1500,
    created_at: '2026-10-15T09:00:00.000Z',
  },
  {
    id: 'cust_02',
    business_id: 'biz_default_01',
    name: 'Farzana Akter',
    phone: '01711-987654',
    email: 'farzana.akter@outlook.com',
    address: 'Flat B3, Green Valley, Uttara Sector 4, Dhaka',
    code: 'CUST-102',
    opening_balance: 0,
    notes: 'Preferred payment via bKash.',
    total_purchases: 4200,
    total_paid: 4200,
    outstanding_due: 0,
    created_at: '2026-10-20T11:00:00.000Z',
  },
  {
    id: 'cust_03',
    business_id: 'biz_default_01',
    name: 'Haji Mokbul Hossain',
    phone: '01912-334455',
    address: 'Mokbul Villa, Mirpur-10, Dhaka',
    code: 'CUST-103',
    opening_balance: 1000,
    notes: 'Wholesale & bulk residential buyer.',
    total_purchases: 12500,
    total_paid: 9500,
    outstanding_due: 3000,
    created_at: '2026-10-25T14:00:00.000Z',
  },
];

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: 'supp_01',
    business_id: 'biz_default_01',
    name: 'Meghna Food & Consumers Ltd',
    phone: '01713-112233',
    email: 'sales@meghnagroup.biz',
    address: 'Bir Uttam C.R. Datta Road, Dhaka',
    total_purchased: 45000,
    total_paid: 37000,
    outstanding_due: 8000,
    created_at: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'supp_02',
    business_id: 'biz_default_01',
    name: 'Square Consumer Products Ltd',
    phone: '01814-556677',
    email: 'order@squaregroup.com',
    address: 'Square Centre, Mohakhali C/A, Dhaka',
    total_purchased: 32000,
    total_paid: 32000,
    outstanding_due: 0,
    created_at: '2026-10-05T10:00:00.000Z',
  },
];

export const INITIAL_INVOICES: Invoice[] = [
  {
    id: 'inv_20261109_001',
    business_id: 'biz_default_01',
    invoice_number: 'BM-202611-001',
    date: '2026-11-09T08:30:00.000Z',
    customer_id: 'cust_01',
    customer_name: 'Rahim Chowdhury',
    customer_phone: '01819-234567',
    customer_address: 'Dhanmondi, Dhaka',
    items: [
      {
        id: 'item_01',
        invoice_id: 'inv_20261109_001',
        product_id: 'prod_rice_01',
        product_name: 'Premium Miniket Rice',
        quality_id: 'q_rice_prem',
        quality_name: 'Premium Silk Sorted',
        variant_id: 'v_rice_p_1kg',
        base_size_weight: 1,
        base_price: 100,
        unit: 'kg',
        selected_size_weight: 2.5,
        unit_price: 250,
        package_quantity: 1,
        line_total: 250,
        purchase_cost: 212.5,
      },
      {
        id: 'item_02',
        invoice_id: 'inv_20261109_001',
        product_id: 'prod_oil_02',
        product_name: 'Pure Soybean Cooking Oil',
        quality_id: 'q_oil_grade1',
        quality_name: 'Grade-A Fortified',
        variant_id: 'v_oil_2l',
        base_size_weight: 2,
        base_price: 365,
        unit: 'L',
        selected_size_weight: 2,
        unit_price: 365,
        package_quantity: 1,
        line_total: 365,
        purchase_cost: 325,
      },
    ],
    subtotal: 615,
    discount_type: 'fixed',
    discount_value: 15,
    discount_amount: 15,
    additional_charges: 0,
    tax_rate: 0,
    tax_amount: 0,
    grand_total: 600,
    paid_amount: 400,
    due_amount: 200,
    payment_method: 'Cash',
    payment_status: 'partial',
    created_at: '2026-11-09T08:30:00.000Z',
    updated_at: '2026-11-09T08:30:00.000Z',
  },
];

export const INITIAL_EXPENSES: Expense[] = [
  {
    id: 'exp_01',
    business_id: 'biz_default_01',
    title: 'Shop Monthly Rent (Advance)',
    category: 'Rent',
    amount: 15000,
    date: '2026-11-01',
    payment_method: 'Bank Transfer',
    notes: 'Ground floor retail stall rent for November',
    created_at: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'exp_02',
    business_id: 'biz_default_01',
    title: 'Electricity & Utility Bill',
    category: 'Electricity',
    amount: 3200,
    date: '2026-11-05',
    payment_method: 'bKash / MFS',
    notes: 'DESCO commercial bill paid via bKash',
    created_at: '2026-11-05T14:00:00.000Z',
  },
  {
    id: 'exp_03',
    business_id: 'biz_default_01',
    title: 'Commercial Poly Bags & Packaging',
    category: 'Packaging',
    amount: 850,
    date: '2026-11-07',
    payment_method: 'Cash',
    notes: '1000 pcs biodegradable grocery shopping bags',
    created_at: '2026-11-07T16:00:00.000Z',
  },
];

export const INITIAL_SYNC_LOGS: SyncLog[] = [
  {
    id: 'sync_init',
    timestamp: new Date().toISOString(),
    action: 'Database Initialized',
    status: 'synced',
    details: 'Offline-first database initialized with encrypted local persistence.',
  },
];

/**
 * Storage helpers
 */
export function getLocal<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch {
    return defaultValue;
  }
}

const KEY_TO_SQLITE_TABLE: Record<string, SqliteCollectionName> = {
  [STORAGE_KEYS.PRODUCTS]: 'products',
  [STORAGE_KEYS.CUSTOMERS]: 'customers',
  [STORAGE_KEYS.SUPPLIERS]: 'suppliers',
  [STORAGE_KEYS.INVOICES]: 'invoices',
  [STORAGE_KEYS.PURCHASES]: 'purchases',
  [STORAGE_KEYS.STOCK_MOVEMENTS]: 'stock_movements',
  [STORAGE_KEYS.PAYMENTS]: 'payments',
  [STORAGE_KEYS.EXPENSES]: 'expenses',
};

export function setLocal<T>(key: string, value: T): void {
  try {
    const serialized = JSON.stringify(value);
    localStorage.setItem(key, serialized);
    mirrorToIndexedDB(key, serialized);
    if (isSqliteReady()) {
      const table = KEY_TO_SQLITE_TABLE[key];
      if (table && Array.isArray(value)) {
        replaceCollectionInSqlite(table, value);
      } else {
        setKvInSqlite(key, serialized);
      }
    }
  } catch (err) {
    console.error('Local storage write failure:', err);
  }
}

export function hasRealUserData(): boolean {
  return localStorage.getItem(STORAGE_KEYS.HAS_USER_DATA) === 'true';
}

export function markUserHasRealData(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.HAS_USER_DATA, 'true');
    mirrorToIndexedDB(STORAGE_KEYS.HAS_USER_DATA, 'true');
    if (isSqliteReady()) {
      setKvInSqlite(STORAGE_KEYS.HAS_USER_DATA, 'true');
    }
  } catch {
    // ignore
  }
}

export function hasPendingCloudSync(): boolean {
  return localStorage.getItem(STORAGE_KEYS.PENDING_CLOUD_SYNC) === 'true';
}

export function setPendingCloudSync(pending: boolean): void {
  try {
    const val = pending ? 'true' : 'false';
    localStorage.setItem(STORAGE_KEYS.PENDING_CLOUD_SYNC, val);
    mirrorToIndexedDB(STORAGE_KEYS.PENDING_CLOUD_SYNC, val);
    if (isSqliteReady()) {
      setKvInSqlite(STORAGE_KEYS.PENDING_CLOUD_SYNC, val);
    }
  } catch {
    // ignore
  }
}

export interface QueuedCloudDeletion {
  collection: string;
  id: string;
}

export function queueCloudDeletion(collection: string, id: string): void {
  const current = getLocal<QueuedCloudDeletion[]>(STORAGE_KEYS.DELETED_CLOUD_QUEUE, []);
  if (!current.some((item) => item.collection === collection && item.id === id)) {
    setLocal(STORAGE_KEYS.DELETED_CLOUD_QUEUE, [...current, { collection, id }]);
  }
}

export function getQueuedCloudDeletions(): QueuedCloudDeletion[] {
  return getLocal<QueuedCloudDeletion[]>(STORAGE_KEYS.DELETED_CLOUD_QUEUE, []);
}

export function clearQueuedCloudDeletions(): void {
  setLocal<QueuedCloudDeletion[]>(STORAGE_KEYS.DELETED_CLOUD_QUEUE, []);
}

/**
 * Initialize all stores if empty
 */
export function initDatabase() {
  const hadExistingProducts = Boolean(localStorage.getItem(STORAGE_KEYS.PRODUCTS));
  const hadExistingInvoices = Boolean(localStorage.getItem(STORAGE_KEYS.INVOICES));

  if (!hadExistingProducts) {
    setLocal(STORAGE_KEYS.PRODUCTS, INITIAL_PRODUCTS);
  } else if (!localStorage.getItem(DEFAULT_PRODUCTS_PURGED_KEY)) {
    const existingProds = getLocal<Product[]>(STORAGE_KEYS.PRODUCTS, []);
    const removedIds = existingProds
      .filter((p) => LEGACY_DEFAULT_PRODUCT_IDS.has(p.id))
      .map((p) => p.id);
    if (removedIds.length > 0) {
      const remainingProds = existingProds.filter((p) => !LEGACY_DEFAULT_PRODUCT_IDS.has(p.id));
      setLocal(STORAGE_KEYS.PRODUCTS, remainingProds);
      removedIds.forEach((id) => queueCloudDeletion('products', id));
      setPendingCloudSync(true);
    }
    setLocal(DEFAULT_PRODUCTS_PURGED_KEY, true);
  }
  if (!localStorage.getItem(STORAGE_KEYS.CUSTOMERS)) {
    setLocal(STORAGE_KEYS.CUSTOMERS, INITIAL_CUSTOMERS);
  }
  if (!localStorage.getItem(STORAGE_KEYS.SUPPLIERS)) {
    setLocal(STORAGE_KEYS.SUPPLIERS, INITIAL_SUPPLIERS);
  }
  if (!hadExistingInvoices) {
    setLocal(STORAGE_KEYS.INVOICES, INITIAL_INVOICES);
  }
  if (!localStorage.getItem(STORAGE_KEYS.EXPENSES)) {
    setLocal(STORAGE_KEYS.EXPENSES, INITIAL_EXPENSES);
  }
  if (!localStorage.getItem(STORAGE_KEYS.SETTINGS)) {
    setLocal(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  }
  if (!localStorage.getItem(STORAGE_KEYS.SYNC_LOGS)) {
    setLocal(STORAGE_KEYS.SYNC_LOGS, INITIAL_SYNC_LOGS);
  }
  if (!localStorage.getItem(STORAGE_KEYS.CATEGORIES)) {
    setLocal(STORAGE_KEYS.CATEGORIES, INITIAL_CATEGORIES);
  }
  if (!localStorage.getItem(STORAGE_KEYS.UNITS)) {
    setLocal(STORAGE_KEYS.UNITS, INITIAL_UNITS);
  }

  // Upgrade safety: if upgrading from an older version that already had customized local records, preserve them
  if (!hasRealUserData() && (hadExistingProducts || hadExistingInvoices)) {
    const prods = getLocal<Product[]>(STORAGE_KEYS.PRODUCTS, []);
    const invs = getLocal<Invoice[]>(STORAGE_KEYS.INVOICES, []);
    const custs = getLocal<Customer[]>(STORAGE_KEYS.CUSTOMERS, []);
    const purs = getLocal<Purchase[]>(STORAGE_KEYS.PURCHASES, []);
    const isCustomized =
      prods.length !== INITIAL_PRODUCTS.length ||
      invs.length !== INITIAL_INVOICES.length ||
      custs.length !== INITIAL_CUSTOMERS.length ||
      purs.length > 0 ||
      prods.some((p) => !INITIAL_PRODUCTS.some((ip) => ip.id === p.id));
    if (isCustomized) {
      markUserHasRealData();
      setPendingCloudSync(true);
    }
  }

  // Clean up legacy local admin storage keys if present
  localStorage.removeItem('bm_users_v1');
  localStorage.removeItem('bm_current_user_v1');
}

export { STORAGE_KEYS };
