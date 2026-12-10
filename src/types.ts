export type EventType = 'DELIVERY'|'MAINTENANCE'|'REPAIR'|'TIRE_REPLACEMENT'|'DIAGNOSTIC';
export interface VehicleEvent { id:string; type:EventType; date:string; mileageKm:number; title:string; description?:string; serviceCenter?:string; verified:boolean; source:'TOGG_OEM_MOCK'; }
export interface ServiceRecord { id:string; date:string; mileageKm:number; serviceType:string; authorized:boolean; operations:string[]; replacedParts:string[]; }
export interface DamageRecord { id:string; date:string; component:string; severity:'MINOR'|'MODERATE'|'SEVERE'; repair:string; }
export interface BatteryRecord { healthPercent:number; usableCapacityKwh:number; fastChargingSessions:number; alerts:number; warranty:'ACTIVE'|'EXPIRED'; }
export interface Vehicle { id:string; vin:string; vinHash:string; manufacturer:'Togg'; model:'T10X'|'T10F'; trim:string; modelYear:number; drivetrain:string; batteryCapacityKwh:number; currentMileageKm:number; exteriorColor:string; mockData:true; scenario:string; events:VehicleEvent[]; services:ServiceRecord[]; damages:DamageRecord[]; battery:BatteryRecord; }
export interface Consent { id:string; vehicleId:string; sellerWallet:string; consentVersion:number; status:'ACTIVE'|'REVOKED'; scope:string[]; grantedAt:string; revokedAt?:string; }
export interface Db { vehicles:Vehicle[]; consents:Consent[]; payments:Payment[]; entitlements:Entitlement[]; reports:Report[]; nonces:Nonce[]; faucet:Record<string,string>; auditLogs:AuditLog[]; }
export interface Payment { id:string; transactionHash:string; vehicleId:string; buyerWallet:string; status:'VERIFIED'|'REJECTED'|'PENDING'; amountRaw:string; amountUsdc:number; currency:'USDC'; createdAt:string; }
export interface Entitlement { id:string; vehicleId:string; walletAddress:string; paymentId:string; status:'ACTIVE'|'REVOKED'; grantedAt:string; }
export interface Report { id:string; vehicleId:string; version:number; report:any; hash:string; status:'GENERATED'|'ATTESTED'|'ATTESTATION_PENDING'|'ATTESTATION_FAILED'; transactionHash?:string; }
export interface Nonce { wallet:string; nonce:string; message:string; expiresAt:number; consumed:boolean; }
export interface AuditLog { action:string; vehicleId?:string; wallet?:string; metadata?:Record<string,unknown>; at?:string; }
