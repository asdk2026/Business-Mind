import { createClient, SupabaseClient } from '@supabase/supabase-js';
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
  SyncQueueItem,
  UserAccount,
  FirebaseUserRole,
  UserPermissions,
} from '../types';
import { QueuedCloudDeletion } from './db';
import { ADMIN_PERMISSIONS, normalizePermissions, ROOT_ADMIN_EMAIL } from './permissions';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let clientInstance: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      SUPABASE_URL.startsWith('https://') &&
      !SUPABASE_URL.includes('YOUR_') &&
      !SUPABASE_ANON_KEY.includes('YOUR_')
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }
  return clientInstance;
}

export async function signInSupabaseEmail(
  email: string,
  password: string
): Promise<{ success: boolean; error?: string; userId?: string; email?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    return { success: false, error: error.message };
  }
  return {
    success: true,
    userId: data.user?.id,
    email: data.user?.email || email.trim().toLowerCase(),
  };
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.auth.signOut();
  } catch {
    // ignore offline sign-out errors
  }
}

export async function hasActiveSupabaseSession(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { data } = await client.auth.getSession();
    return Boolean(data.session?.user);
  } catch {
    return false;
  }
}

export async function getSupabaseSessionEmail(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data.session?.user?.email || null;
  } catch {
    return null;
  }
}

export async function getSupabaseSessionUser(): Promise<{ id: string; email: string } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    const user = data.session?.user;
    if (!user?.email) return null;
    return { id: user.id, email: user.email };
  } catch {
    return null;
  }
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  configured: boolean;
  authenticated: boolean;
  email: string | null;
  message: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      configured: false,
      authenticated: false,
      email: null,
      message: 'VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are not set yet.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      configured: true,
      authenticated: false,
      email: null,
      message: 'Device is offline. Local SQLite is active.',
    };
  }
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      configured: false,
      authenticated: false,
      email: null,
      message: 'Supabase client failed to initialize.',
    };
  }
  const email = await getSupabaseSessionEmail();
  if (!email) {
    return {
      ok: false,
      configured: true,
      authenticated: false,
      email: null,
      message: 'Supabase keys detected. Sign in with your Supabase Auth email & password to enable RLS sync.',
    };
  }
  try {
    const { error } = await client.from('settings').select('business_id').limit(1);
    if (error) {
      return {
        ok: false,
        configured: true,
        authenticated: true,
        email,
        message: `Connected as ${email}, but database check failed: ${error.message}`,
      };
    }
    return {
      ok: true,
      configured: true,
      authenticated: true,
      email,
      message: `Connected to Supabase PostgreSQL as ${email}. Ready to sync all 11 tables.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: true,
      authenticated: true,
      email,
      message: err?.message || 'Unable to reach Supabase server.',
    };
  }
}

function makeSlugId(prefix: string, name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${prefix}_${clean || 'item'}`;
}

export interface StoreSyncPayload {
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
}

export async function pushStoreToSupabase(
  payload: StoreSyncPayload
): Promise<{ success: boolean; message: string; syncedAt: string }> {
  const nowIso = new Date().toISOString();
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      message: 'Supabase not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      syncedAt: nowIso,
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      success: false,
      message: 'Offline mode active. Changes are safely saved locally.',
      syncedAt: nowIso,
    };
  }

  const authenticated = await hasActiveSupabaseSession();
  if (!authenticated) {
    return {
      success: false,
      message: 'Sign in with a Supabase Auth account first to sync (RLS requires an authenticated session).',
      syncedAt: nowIso,
    };
  }

  try {
    const bizId = payload.settings.business_id || 'biz_default_01';

    // 1. Settings
    const settingsRow = {
      business_id: bizId,
      business_name: payload.settings.business_name || '',
      owner_name: payload.settings.owner_name || '',
      phone: payload.settings.phone || '',
      email: payload.settings.email || '',
      address: payload.settings.address || '',
      logo_url: payload.settings.logo_url || '',
      currency: payload.settings.currency || '৳',
      tax_rate: payload.settings.tax_rate ?? 0,
      invoice_prefix: payload.settings.invoice_prefix || 'BM-',
      invoice_footer: payload.settings.invoice_footer || '',
      low_stock_threshold: payload.settings.low_stock_threshold ?? 15,
      allow_negative_stock: Boolean(payload.settings.allow_negative_stock),
      language: payload.settings.language || 'en',
      theme: payload.settings.theme || 'dark',
      text_sizes: payload.settings.text_sizes || {},
      auto_sync: Boolean(payload.settings.auto_sync),
      last_sync_time: nowIso,
      updated_at: payload.settings.updated_at || nowIso,
      version: payload.settings.version || 1,
    };
    const { error: settingsErr } = await client
      .from('settings')
      .upsert(settingsRow, { onConflict: 'business_id' });
    if (settingsErr) throw settingsErr;

    // 2. Categories & Units (replace list scoped to business_id)
    const catRows = payload.categories.map((name) => ({
      id: makeSlugId('cat', name),
      business_id: bizId,
      name,
      updated_at: nowIso,
    }));
    const { error: delCatErr } = await client.from('categories').delete().eq('business_id', bizId);
    if (delCatErr) throw delCatErr;
    if (catRows.length > 0) {
      const { error: catErr } = await client.from('categories').upsert(catRows, { onConflict: 'id' });
      if (catErr) throw catErr;
    }

    if (Array.isArray(payload.units)) {
      const unitRows = payload.units.map((name) => ({
        id: makeSlugId('unit', name),
        business_id: bizId,
        name,
        updated_at: nowIso,
      }));
      const { error: delUnitErr } = await client.from('units').delete().eq('business_id', bizId);
      if (delUnitErr) throw delUnitErr;
      if (unitRows.length > 0) {
        const { error: unitErr } = await client.from('units').upsert(unitRows, { onConflict: 'id' });
        if (unitErr) throw unitErr;
      }
    }

    // 3. Upsert entity tables
    const upsertTable = async (table: string, rows: Record<string, any>[]) => {
      if (rows.length === 0) return;
      const { error } = await client.from(table).upsert(rows, { onConflict: 'id' });
      if (error) throw error;
    };

    await upsertTable(
      'products',
      payload.products.map((p) => ({
        id: p.id,
        business_id: p.business_id || bizId,
        name: p.name,
        code: p.code || '',
        barcode: p.barcode || '',
        category: p.category || '',
        brand: p.brand ?? null,
        description: p.description ?? null,
        image_url: p.image_url ?? null,
        qualities: p.qualities || [],
        is_deleted: Boolean(p.is_deleted),
        created_at: p.created_at || nowIso,
        updated_at: p.updated_at || nowIso,
        version: p.version || 1,
      }))
    );

    await upsertTable(
      'customers',
      payload.customers.map((c) => ({
        id: c.id,
        business_id: c.business_id || bizId,
        name: c.name,
        phone: c.phone || '',
        email: c.email ?? null,
        address: c.address || '',
        code: c.code || '',
        opening_balance: c.opening_balance ?? 0,
        notes: c.notes ?? null,
        total_purchases: c.total_purchases ?? 0,
        total_paid: c.total_paid ?? 0,
        outstanding_due: c.outstanding_due ?? 0,
        created_at: c.created_at || nowIso,
        updated_at: c.updated_at || c.created_at || nowIso,
        version: c.version || 1,
      }))
    );

    await upsertTable(
      'suppliers',
      payload.suppliers.map((s) => ({
        id: s.id,
        business_id: s.business_id || bizId,
        name: s.name,
        phone: s.phone || '',
        email: s.email ?? null,
        address: s.address ?? null,
        total_purchased: s.total_purchased ?? 0,
        total_paid: s.total_paid ?? 0,
        outstanding_due: s.outstanding_due ?? 0,
        created_at: s.created_at || nowIso,
        updated_at: s.updated_at || s.created_at || nowIso,
        version: s.version || 1,
      }))
    );

    await upsertTable(
      'invoices',
      payload.invoices.map((i) => ({
        id: i.id,
        business_id: i.business_id || bizId,
        invoice_number: i.invoice_number,
        date: i.date || nowIso,
        customer_id: i.customer_id ?? null,
        customer_name: i.customer_name || '',
        customer_phone: i.customer_phone || '',
        customer_address: i.customer_address ?? null,
        items: i.items || [],
        subtotal: i.subtotal ?? 0,
        discount_type: i.discount_type || 'fixed',
        discount_value: i.discount_value ?? 0,
        discount_amount: i.discount_amount ?? 0,
        additional_charges: i.additional_charges ?? 0,
        tax_rate: i.tax_rate ?? 0,
        tax_amount: i.tax_amount ?? 0,
        grand_total: i.grand_total ?? 0,
        paid_amount: i.paid_amount ?? 0,
        due_amount: i.due_amount ?? 0,
        payment_method: i.payment_method || 'Cash',
        payment_status: i.payment_status || 'paid',
        notes: i.notes ?? null,
        created_at: i.created_at || nowIso,
        updated_at: i.updated_at || nowIso,
        version: i.version || 1,
      }))
    );

    await upsertTable(
      'purchases',
      payload.purchases.map((p) => ({
        id: p.id,
        business_id: p.business_id || bizId,
        purchase_number: p.purchase_number,
        purchase_date: p.purchase_date || nowIso,
        supplier_id: p.supplier_id ?? null,
        supplier_name: p.supplier_name || '',
        supplier_phone: p.supplier_phone || '',
        items: p.items || [],
        subtotal: p.subtotal ?? 0,
        discount: p.discount ?? 0,
        additional_charges: p.additional_charges ?? 0,
        grand_total: p.grand_total ?? 0,
        paid_amount: p.paid_amount ?? 0,
        supplier_due: p.supplier_due ?? 0,
        payment_status: p.payment_status || 'paid',
        notes: p.notes ?? null,
        created_at: p.created_at || nowIso,
        updated_at: p.updated_at || p.created_at || nowIso,
        version: p.version || 1,
      }))
    );

    await upsertTable(
      'stock_movements',
      payload.stockMovements.map((m) => ({
        id: m.id,
        business_id: m.business_id || bizId,
        product_id: m.product_id,
        variant_id: m.variant_id,
        product_name: m.product_name || '',
        variant_info: m.variant_info || '',
        type: m.type,
        quantity: m.quantity ?? 0,
        previous_stock: m.previous_stock ?? 0,
        new_stock: m.new_stock ?? 0,
        reference_id: m.reference_id ?? null,
        notes: m.notes ?? null,
        timestamp: m.timestamp || nowIso,
        updated_at: m.updated_at || m.timestamp || nowIso,
        version: m.version || 1,
      }))
    );

    await upsertTable(
      'payments',
      payload.payments.map((pay) => ({
        id: pay.id,
        business_id: pay.business_id || bizId,
        type: pay.type,
        party_id: pay.party_id ?? null,
        party_name: pay.party_name || '',
        party_phone: pay.party_phone ?? null,
        reference_id: pay.reference_id ?? null,
        reference_number: pay.reference_number ?? null,
        amount: pay.amount ?? 0,
        payment_date: pay.payment_date || nowIso,
        payment_method: pay.payment_method || 'Cash',
        notes: pay.notes ?? null,
        updated_at: pay.updated_at || pay.payment_date || nowIso,
        version: pay.version || 1,
      }))
    );

    await upsertTable(
      'expenses',
      payload.expenses.map((e) => ({
        id: e.id,
        business_id: e.business_id || bizId,
        title: e.title,
        category: e.category || '',
        amount: e.amount ?? 0,
        date: e.date,
        payment_method: e.payment_method || 'Cash',
        notes: e.notes ?? null,
        attachment_url: e.attachment_url ?? null,
        created_at: e.created_at || nowIso,
        updated_at: e.updated_at || e.created_at || nowIso,
        version: e.version || 1,
      }))
    );

    // 4. Process queued deletions
    const allowedTables = new Set([
      'products',
      'customers',
      'suppliers',
      'invoices',
      'purchases',
      'stock_movements',
      'payments',
      'expenses',
    ]);
    for (const del of payload.deletedRefs || []) {
      if (allowedTables.has(del.collection) && del.id) {
        await client.from(del.collection).delete().eq('id', del.id);
      }
    }

    return {
      success: true,
      message: `Synced ${payload.products.length} products, ${payload.invoices.length} invoices & ${payload.customers.length} customers to Supabase.`,
      syncedAt: nowIso,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Failed to push data to Supabase.',
      syncedAt: nowIso,
    };
  }
}

export async function pullStoreFromSupabase(): Promise<{
  success: boolean;
  data?: {
    products?: Product[];
    customers?: Customer[];
    suppliers?: Supplier[];
    invoices?: Invoice[];
    purchases?: Purchase[];
    stockMovements?: StockMovement[];
    payments?: PaymentRecord[];
    expenses?: Expense[];
    categories?: string[];
    units?: string[];
    settings?: BusinessSettings;
  };
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      message: 'Supabase not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      success: false,
      message: 'Offline mode active.',
    };
  }

  const authenticated = await hasActiveSupabaseSession();
  if (!authenticated) {
    return {
      success: false,
      message: 'Sign in with a Supabase Auth account first to pull data (RLS requires an authenticated session).',
    };
  }

  try {
    const [
      prodRes,
      custRes,
      suppRes,
      invRes,
      purRes,
      movRes,
      payRes,
      expRes,
      catRes,
      unitRes,
      setRes,
    ] = await Promise.all([
      client.from('products').select('*'),
      client.from('customers').select('*'),
      client.from('suppliers').select('*'),
      client.from('invoices').select('*'),
      client.from('purchases').select('*'),
      client.from('stock_movements').select('*'),
      client.from('payments').select('*'),
      client.from('expenses').select('*'),
      client.from('categories').select('*'),
      client.from('units').select('*'),
      client.from('settings').select('*').limit(1),
    ]);

    const firstError = [
      prodRes.error,
      custRes.error,
      suppRes.error,
      invRes.error,
      purRes.error,
      movRes.error,
      payRes.error,
      expRes.error,
      catRes.error,
      unitRes.error,
      setRes.error,
    ].find(Boolean);
    if (firstError) throw firstError;

    const products = (prodRes.data || []) as Product[];
    const customers = (custRes.data || []) as Customer[];
    const suppliers = (suppRes.data || []) as Supplier[];
    const invoices = (invRes.data || []) as Invoice[];
    const purchases = (purRes.data || []) as Purchase[];
    const stockMovements = (movRes.data || []) as StockMovement[];
    const payments = (payRes.data || []) as PaymentRecord[];
    const expenses = (expRes.data || []) as Expense[];
    const categories = (catRes.data || []).map((r: any) => String(r.name)).filter(Boolean);
    const units = (unitRes.data || []).map((r: any) => String(r.name)).filter(Boolean);
    const settings =
      setRes.data && setRes.data.length > 0 ? (setRes.data[0] as BusinessSettings) : undefined;

    return {
      success: true,
      data: {
        products: products.length > 0 ? products : undefined,
        customers: customers.length > 0 ? customers : undefined,
        suppliers: suppliers.length > 0 ? suppliers : undefined,
        invoices: invoices.length > 0 ? invoices : undefined,
        purchases: purchases.length > 0 ? purchases : undefined,
        stockMovements: stockMovements.length > 0 ? stockMovements : undefined,
        payments: payments.length > 0 ? payments : undefined,
        expenses: expenses.length > 0 ? expenses : undefined,
        categories: categories.length > 0 ? categories : undefined,
        units: units.length > 0 ? units : undefined,
        settings,
      },
      message: `Pulled ${products.length} products, ${invoices.length} invoices & ${customers.length} customers from Supabase.`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Failed to pull data from Supabase.',
    };
  }
}

export async function flushSyncQueueToSupabase(
  queue: SyncQueueItem[]
): Promise<{ success: boolean; processedIds: string[]; error?: string }> {
  const client = getSupabaseClient();
  if (!client || queue.length === 0) {
    return { success: false, processedIds: [] };
  }
  const authenticated = await hasActiveSupabaseSession();
  if (!authenticated) {
    return {
      success: false,
      processedIds: [],
      error: 'Not authenticated with Supabase.',
    };
  }

  const allowedTables = new Set([
    'products',
    'customers',
    'suppliers',
    'invoices',
    'purchases',
    'stock_movements',
    'payments',
    'expenses',
  ]);
  const processedIds: string[] = [];

  for (const item of queue) {
    if (!allowedTables.has(item.collection_name)) {
      processedIds.push(item.op_id);
      continue;
    }
    try {
      if (item.op_type === 'delete') {
        const { error } = await client.from(item.collection_name).delete().eq('id', item.doc_id);
        if (error) return { success: false, processedIds, error: error.message };
      } else if (item.payload_json) {
        const parsed = JSON.parse(item.payload_json);
        const { error } = await client
          .from(item.collection_name)
          .upsert(parsed, { onConflict: 'id' });
        if (error) return { success: false, processedIds, error: error.message };
      }
      processedIds.push(item.op_id);
    } catch (err: any) {
      return { success: false, processedIds, error: err?.message || 'Queue sync failed' };
    }
  }

  return { success: true, processedIds };
}

// ============================================================================
// Supabase Admin & Access Control (app_users table + non-destructive signUp)
// ============================================================================

function mapRowToUserAccount(row: Record<string, any>): UserAccount {
  const role: FirebaseUserRole =
    row.role === 'admin' || row.role === 'manager' || row.role === 'user'
      ? row.role
      : 'user';
  return {
    uid: String(row.id),
    email: String(row.email || '').trim().toLowerCase(),
    name: String(row.name || row.email || 'User'),
    phone: row.phone ? String(row.phone) : undefined,
    role,
    isActive: row.is_active !== false,
    permissions: normalizePermissions(role, row.permissions as UserPermissions),
    created_by: row.created_by ? String(row.created_by) : undefined,
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: String(row.updated_at || new Date().toISOString()),
    last_login: row.last_login ? String(row.last_login) : undefined,
  };
}

function mapUserAccountToRow(user: UserAccount) {
  const nowIso = new Date().toISOString();
  return {
    id: user.uid,
    email: user.email.trim().toLowerCase(),
    name: user.name.trim(),
    phone: user.phone?.trim() || null,
    role: user.role,
    is_active: Boolean(user.isActive),
    permissions: normalizePermissions(user.role, user.permissions),
    created_by: user.created_by || null,
    created_at: user.created_at || nowIso,
    updated_at: nowIso,
    last_login: user.last_login || null,
  };
}

export async function fetchAppUsersFromSupabase(): Promise<{
  success: boolean;
  users: UserAccount[];
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, users: [], error: 'Supabase is not configured.' };
  }
  const authenticated = await hasActiveSupabaseSession();
  if (!authenticated) {
    return { success: false, users: [], error: 'Sign in with Supabase Auth first.' };
  }
  try {
    const { data, error } = await client
      .from('app_users')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      return { success: false, users: [], error: error.message };
    }
    return {
      success: true,
      users: (data || []).map((row) => mapRowToUserAccount(row)),
    };
  } catch (err: any) {
    return {
      success: false,
      users: [],
      error: err?.message || 'Failed to load users from Supabase.',
    };
  }
}

export async function fetchMyAppUserProfileFromSupabase(
  email: string,
  authUid?: string
): Promise<{
  success: boolean;
  user?: UserAccount;
  notFound?: boolean;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const { data, error } = await client
      .from('app_users')
      .select('*')
      .eq('email', normalizedEmail)
      .maybeSingle();
    if (error) {
      return { success: false, error: error.message };
    }
    if (!data) {
      // Auto-bootstrap root admin profile on first sign-in if missing
      if (normalizedEmail === ROOT_ADMIN_EMAIL.toLowerCase()) {
        const nowIso = new Date().toISOString();
        const rootProfile: UserAccount = {
          uid: authUid || 'supabase_root_admin',
          email: normalizedEmail,
          name: 'Admin',
          role: 'admin',
          isActive: true,
          permissions: structuredClone(ADMIN_PERMISSIONS),
          created_at: nowIso,
          updated_at: nowIso,
          last_login: nowIso,
        };
        await client.from('app_users').upsert(mapUserAccountToRow(rootProfile), { onConflict: 'email' });
        return { success: true, user: rootProfile };
      }
      return { success: true, notFound: true };
    }
    const mapped = mapRowToUserAccount(data);
    // Update last_login best-effort
    client
      .from('app_users')
      .update({ last_login: new Date().toISOString() })
      .eq('id', mapped.uid)
      .then(() => {});
    return { success: true, user: mapped };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to fetch user profile from Supabase.',
    };
  }
}

export async function upsertAppUserInSupabase(user: UserAccount): Promise<{
  success: boolean;
  user?: UserAccount;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  try {
    const row = mapUserAccountToRow(user);
    const { data, error } = await client
      .from('app_users')
      .upsert(row, { onConflict: 'email' })
      .select('*')
      .single();
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, user: mapRowToUserAccount(data) };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to save user in Supabase.',
    };
  }
}

export async function updateAppUserInSupabase(
  uid: string,
  updates: Partial<Pick<UserAccount, 'name' | 'phone' | 'role' | 'isActive' | 'permissions'>>
): Promise<{
  success: boolean;
  user?: UserAccount;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  try {
    const patch: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.name !== undefined) patch.name = updates.name.trim();
    if (updates.phone !== undefined) patch.phone = updates.phone.trim() || null;
    if (updates.role !== undefined) patch.role = updates.role;
    if (updates.isActive !== undefined) patch.is_active = Boolean(updates.isActive);
    if (updates.permissions !== undefined && updates.role !== undefined) {
      patch.permissions = normalizePermissions(updates.role, updates.permissions);
    } else if (updates.permissions !== undefined) {
      patch.permissions = updates.permissions;
    }

    const { data, error } = await client
      .from('app_users')
      .update(patch)
      .eq('id', uid)
      .select('*')
      .single();
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, user: mapRowToUserAccount(data) };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to update user in Supabase.',
    };
  }
}

export async function deleteAppUserFromSupabase(uid: string): Promise<{
  success: boolean;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  try {
    const { error } = await client.from('app_users').delete().eq('id', uid);
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to delete user from Supabase.',
    };
  }
}

/**
 * Creates a Supabase Auth user via a temporary non-persisting client
 * so the currently logged-in Admin session is never replaced.
 */
export async function signUpSupabaseStaffAuth(
  email: string,
  password: string,
  name: string
): Promise<{ success: boolean; userId?: string; alreadyExists?: boolean; needsConfirm?: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Supabase is not configured.' };
  }
  try {
    const tempClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'bm_temp_staff_signup',
      },
    });
    const { data, error } = await tempClient.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { name: name.trim() },
      },
    });
    if (error) {
      const msg = error.message || '';
      if (msg.toLowerCase().includes('already registered')) {
        return { success: true, alreadyExists: true };
      }
      return { success: false, error: msg };
    }
    return {
      success: true,
      userId: data.user?.id,
      needsConfirm: Boolean(data.user && !data.session),
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to register staff account in Supabase Auth.',
    };
  }
}
