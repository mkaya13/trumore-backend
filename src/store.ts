import { createHash, randomUUID } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from './config';
import { Db, Vehicle, Consent, Payment, Entitlement, Report, Nonce, AuditLog } from './types';
import { makeVehicles } from './mockData';

const blank = (): Db => ({ vehicles: [], consents: [], payments: [], entitlements: [], reports: [], nonces: [], faucet: {}, auditLogs: [] });
const uuid = (key: string) => { const h = createHash('sha256').update(key).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const required = <T>(result: { data: T | null; error: any }) => { if (result.error) throw result.error; return result.data as T; };

export class Store {
  private db: Db = blank();
  private path = 'data/local.json';
  private supabase?: SupabaseClient;
  mode = 'local';

  async init() {
    const url = config.supabaseUrl;
    const key = config.supabaseServiceRoleKey;
    if (Boolean(url) !== Boolean(key)) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together');
    if (url && key) { this.supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); this.mode = 'supabase'; return; }
    this.mode = 'local'; await mkdir('data', { recursive: true });
    try { this.db = JSON.parse(await readFile(this.path, 'utf8')); } catch { this.db = blank(); }
    if (!this.db.vehicles.length) await this.seedMockData();
  }

  private async save() { if (!this.supabase) await writeFile(this.path, JSON.stringify(this.db, null, 2)); }
  private get client() { if (!this.supabase) throw new Error('SUPABASE_NOT_CONFIGURED'); return this.supabase; }

  async seedMockData() {
    const source = makeVehicles();
    if (!this.supabase) { this.db.vehicles = source; await this.save(); return source; }
    const client = this.client;
    const vehicleRows = source.map(v => ({ id: uuid(`vehicle:${v.vin}`), vin: v.vin, vin_hash: v.vinHash, manufacturer: v.manufacturer, model: v.model, trim: v.trim, model_year: v.modelYear, drivetrain: v.drivetrain, battery_capacity_kwh: v.batteryCapacityKwh, current_mileage_km: v.currentMileageKm, exterior_color: v.exteriorColor, mock_data: true, scenario: v.scenario }));
    const vehicles = required(await client.from('vehicles').upsert(vehicleRows, { onConflict: 'vin' }).select());
    for (const v of source) {
      const row = vehicles.find((x: any) => x.vin === v.vin) as any;
      if (!row) throw new Error(`Seed vehicle missing: ${v.vin}`);
      await Promise.all([
        client.from('vehicle_events').delete().eq('vehicle_id', row.id),
        client.from('service_records').delete().eq('vehicle_id', row.id),
        client.from('part_replacements').delete().eq('vehicle_id', row.id),
        client.from('mileage_records').delete().eq('vehicle_id', row.id),
        client.from('damage_records').delete().eq('vehicle_id', row.id),
        client.from('battery_records').delete().eq('vehicle_id', row.id)
      ]).then(results => results.forEach(r => { if (r.error) throw r.error; }));
      const eventRows = v.events.map((e, i) => ({ id: uuid(`event:${v.vin}:${i}`), vehicle_id: row.id, event_type: e.type, event_date: e.date, mileage_km: e.mileageKm, title: e.title, description: e.description, service_center: e.serviceCenter, verified: e.verified, source: e.source, metadata: {}, mock_key: `${v.vin}:event:${i}` }));
      const serviceRows = v.services.map((s, i) => ({ id: uuid(`service:${v.vin}:${i}`), vehicle_id: row.id, data: s, mock_key: `${v.vin}:service:${i}` }));
      const partRows = v.services.flatMap((s, i) => s.replacedParts.map((part, j) => ({ id: uuid(`part:${v.vin}:${i}:${j}`), vehicle_id: row.id, data: { serviceId: s.id, part }, mock_key: `${v.vin}:part:${i}:${j}` })));
      const mileageRows = v.events.map((e, i) => ({ id: uuid(`mileage:${v.vin}:${i}`), vehicle_id: row.id, data: { id: e.id, date: e.date, mileageKm: e.mileageKm }, mock_key: `${v.vin}:mileage:${i}` }));
      const damageRows = v.damages.map((d, i) => ({ id: uuid(`damage:${v.vin}:${i}`), vehicle_id: row.id, data: d, mock_key: `${v.vin}:damage:${i}` }));
      const batteryRows = [{ id: uuid(`battery:${v.vin}`), vehicle_id: row.id, data: v.battery, mock_key: `${v.vin}:battery` }];
      for (const [table, rows] of [['vehicle_events', eventRows], ['service_records', serviceRows], ['part_replacements', partRows], ['mileage_records', mileageRows], ['damage_records', damageRows], ['battery_records', batteryRows] ] as const) if (rows.length) required(await client.from(table).upsert(rows as any, { onConflict: 'mock_key' }));
    }
    return this.vehicles();
  }

  async vehicles(): Promise<Vehicle[]> {
    if (!this.supabase) return this.db.vehicles;
    const rows = required(await this.client.from('vehicles').select('*').eq('mock_data', true).order('vin')) as any[];
    return Promise.all(rows.map(row => this.composeVehicle(row)));
  }

  async vehicle(vinHash: string): Promise<Vehicle | undefined> {
    if (!this.supabase) return this.db.vehicles.find(v => v.vinHash === vinHash);
    const row = required(await this.client.from('vehicles').select('*').eq('vin_hash', vinHash).maybeSingle()) as any;
    return row ? this.composeVehicle(row) : undefined;
  }

  private async composeVehicle(row: any): Promise<Vehicle> {
    const c = this.client;
    const [events, services, parts, damages, battery] = await Promise.all([
      c.from('vehicle_events').select('*').eq('vehicle_id', row.id).order('event_date'), c.from('service_records').select('data').eq('vehicle_id', row.id).order('created_at'), c.from('part_replacements').select('data').eq('vehicle_id', row.id), c.from('damage_records').select('data').eq('vehicle_id', row.id), c.from('battery_records').select('data').eq('vehicle_id', row.id).limit(1)
    ]);
    [events, services, parts, damages, battery].forEach(r => { if (r.error) throw r.error; });
    const serviceData = (services.data || []).map((x: any) => ({ ...x.data, replacedParts: (parts.data || []).filter((p: any) => p.data.serviceId === x.data.id).map((p: any) => p.data.part) }));
    return { id: row.id, vin: row.vin, vinHash: row.vin_hash, manufacturer: row.manufacturer, model: row.model, trim: row.trim, modelYear: row.model_year, drivetrain: row.drivetrain, batteryCapacityKwh: Number(row.battery_capacity_kwh), currentMileageKm: row.current_mileage_km, exteriorColor: row.exterior_color, mockData: row.mock_data, scenario: row.scenario, events: (events.data || []).map((e: any) => ({ id: e.id, type: e.event_type, date: e.event_date, mileageKm: e.mileage_km, title: e.title, description: e.description, serviceCenter: e.service_center, verified: e.verified, source: e.source })), services: serviceData, damages: (damages.data || []).map((x: any) => x.data), battery: (battery.data?.[0] as any)?.data || { healthPercent: 0, usableCapacityKwh: 0, fastChargingSessions: 0, alerts: 0, warranty: 'EXPIRED' } } as Vehicle;
  }

  async addNonce(n: Nonce) { if (!this.supabase) { this.db.nonces = this.db.nonces.filter(x => x.wallet !== n.wallet || !x.consumed); this.db.nonces.push(n); return this.save(); } required(await this.client.from('wallet_nonces').upsert({ nonce: n.nonce, wallet: n.wallet, message: n.message, expires_at: new Date(n.expiresAt).toISOString(), consumed: false })); }
  async nonce(n: string) { if (!this.supabase) return this.db.nonces.find(x => x.nonce === n); const x = required(await this.client.from('wallet_nonces').select('*').eq('nonce', n).maybeSingle()) as any; return x && { wallet: x.wallet, nonce: x.nonce, message: x.message, expiresAt: new Date(x.expires_at).getTime(), consumed: x.consumed }; }
  async consumeNonce(n: string) { if (!this.supabase) { const x = await this.nonce(n); if (!x || x.consumed) return false; x.consumed = true; await this.save(); return true; } const result = await this.client.from('wallet_nonces').update({ consumed: true }).eq('nonce', n).eq('consumed', false).select('nonce').maybeSingle(); if (result.error) throw result.error; return !!result.data; }
  async consent(vehicleId: string, wallet: string) { if (!this.supabase) return this.db.consents.find(c => c.vehicleId === vehicleId && c.sellerWallet === wallet && c.status === 'ACTIVE'); const x = required(await this.client.from('seller_consents').select('*').eq('vehicle_id', vehicleId).eq('seller_wallet', wallet).eq('consent_status', 'ACTIVE').maybeSingle()) as any; return x && this.consentOut(x); }
  private consentOut(x: any): Consent { return { id: x.id, vehicleId: x.vehicle_id, sellerWallet: x.seller_wallet, consentVersion: x.consent_version, status: x.consent_status, scope: x.scope, grantedAt: x.granted_at, revokedAt: x.revoked_at }; }
  async setConsent(c: Consent) { if (!this.supabase) { this.db.consents = this.db.consents.filter(x => !(x.vehicleId === c.vehicleId && x.sellerWallet === c.sellerWallet)); this.db.consents.push(c); await this.save(); return c; } const x = required(await this.client.from('seller_consents').upsert({ id: c.id, vehicle_id: c.vehicleId, seller_wallet: c.sellerWallet, consent_version: c.consentVersion, consent_status: c.status, scope: c.scope, granted_at: c.grantedAt, revoked_at: c.revokedAt }, { onConflict: 'vehicle_id,seller_wallet' }).select().single()); return this.consentOut(x); }
  async revokeConsent(vehicleId: string, wallet: string) { const c = await this.consent(vehicleId, wallet); if (!c) return c; c.status = 'REVOKED'; c.revokedAt = new Date().toISOString(); if (!this.supabase) { this.db.consents = this.db.consents.map(x => x.id === c.id ? c : x); await this.save(); } else required(await this.client.from('seller_consents').update({ consent_status: 'REVOKED', revoked_at: c.revokedAt }).eq('id', c.id)); return c; }
  async payment(hash: string) { if (!this.supabase) return this.db.payments.find(p => p.transactionHash === hash); const x = required(await this.client.from('passport_payments').select('*').eq('transaction_hash', hash).maybeSingle()) as any; return x && { id: x.id, transactionHash: x.transaction_hash, vehicleId: x.vehicle_id, buyerWallet: x.buyer_wallet, status: x.status, amountRaw: x.amount_raw, amountUsdc: Number(x.amount_display), currency: x.currency, createdAt: x.created_at }; }
  async addPayment(p: Payment) { if (!this.supabase) { this.db.payments.push(p); await this.save(); return p; } required(await this.client.from('passport_payments').insert({ id: p.id, transaction_hash: p.transactionHash, vehicle_id: p.vehicleId, buyer_wallet: p.buyerWallet, status: p.status, amount_raw: p.amountRaw, amount_display: p.amountUsdc, currency: p.currency, verified_at: p.createdAt })); return p; }
  async entitlement(vehicleId: string, wallet: string) { if (!this.supabase) return this.db.entitlements.find(e => e.vehicleId === vehicleId && e.walletAddress === wallet && e.status === 'ACTIVE'); const x = required(await this.client.from('passport_entitlements').select('*').eq('vehicle_id', vehicleId).eq('wallet_address', wallet).eq('access_status', 'ACTIVE').maybeSingle()) as any; return x && { id: x.id, vehicleId: x.vehicle_id, walletAddress: x.wallet_address, paymentId: x.payment_id, status: x.access_status, grantedAt: x.granted_at }; }
  async addEntitlement(e: Entitlement) { if (!this.supabase) { this.db.entitlements.push(e); await this.save(); return e; } required(await this.client.from('passport_entitlements').insert({ id: e.id, vehicle_id: e.vehicleId, wallet_address: e.walletAddress, payment_id: e.paymentId, access_status: e.status, granted_at: e.grantedAt })); return e; }
  async report(vehicleId: string) { if (!this.supabase) return this.db.reports.find(r => r.vehicleId === vehicleId && r.status !== 'ATTESTATION_FAILED'); const x = required(await this.client.from('vehicle_reports').select('*').eq('vehicle_id', vehicleId).neq('blockchain_status', 'ATTESTATION_FAILED').order('report_version', { ascending: false }).limit(1).maybeSingle()) as any; return x && { id: x.id, vehicleId: x.vehicle_id, version: x.report_version, report: x.report_json, hash: x.passport_hash, status: x.blockchain_status, transactionHash: x.transaction_hash }; }
  async addReport(r: Report) { if (!this.supabase) { this.db.reports.push(r); await this.save(); return r; } required(await this.client.from('vehicle_reports').upsert({ id: r.id, vehicle_id: r.vehicleId, report_version: r.version, report_json: r.report, passport_hash: r.hash, score: r.report.score?.total, certified: r.status === 'ATTESTED', generated_at: r.report.generatedAt, blockchain_status: r.status, transaction_hash: r.transactionHash }, { onConflict: 'vehicle_id,report_version' })); return r; }
  async faucet(wallet: string) { if (!this.supabase) return this.db.faucet[wallet]; const x = required(await this.client.from('faucet_cooldowns').select('last_used_at').eq('wallet', wallet).maybeSingle()) as any; return x?.last_used_at; }
  async setFaucet(wallet: string) { const at = new Date().toISOString(); if (!this.supabase) this.db.faucet[wallet] = at; else required(await this.client.from('faucet_cooldowns').upsert({ wallet, last_used_at: at }, { onConflict: 'wallet' })); await this.save(); }
  async audit(a: AuditLog) { const item = { ...a, at: a.at || new Date().toISOString() }; if (!this.supabase) { this.db.auditLogs.push(item); return this.save(); } required(await this.client.from('audit_logs').insert({ action: item.action, vehicle_id: item.vehicleId, wallet: item.wallet, metadata: item.metadata, created_at: item.at })); }
}
export const store = new Store();
export const id = () => randomUUID();
