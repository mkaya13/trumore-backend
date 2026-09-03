import { keccak256, stringToHex, isAddress, verifyMessage } from 'viem';
import { Vehicle } from './types';
export const normalizeVin=(vin:string)=>vin.trim().toUpperCase();
export function validateVin(vin:string){const normalized=normalizeVin(vin); return {normalized, valid:/^[A-HJ-NPR-Z0-9]{17}$/.test(normalized)};}
export const vehicleId=(vin:string)=>keccak256(stringToHex(normalizeVin(vin)));
export function canonicalize(value:unknown):string { if(value===null||typeof value!=='object') return JSON.stringify(value); if(Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`; return `{${Object.keys(value as object).sort().map(k=>`${JSON.stringify(k)}:${canonicalize((value as Record<string,unknown>)[k])}`).join(',')}}`; }
export const hashPassport=(passport:unknown)=>keccak256(stringToHex(canonicalize(passport)));
export function mileageAnomalies(events:{date:string;mileageKm:number}[]){const sorted=[...events].sort((a,b)=>a.date.localeCompare(b.date)); return sorted.slice(1).filter((e,i)=>e.mileageKm<sorted[i].mileageKm).map(e=>({date:e.date,mileageKm:e.mileageKm,code:'MILEAGE_DECREASE'}));}
export function calculateScore(v:Vehicle){const mileage=mileageAnomalies(v.events).length?35:100; const maintenance=Math.max(0,100-(v.services.length<3?20:0)-(v.scenario==='poor-maintenance'?15:0)); const damage=v.damages.some(d=>d.severity==='SEVERE')?30:v.damages.length?82:100; const battery=Math.max(0,v.battery.healthPercent); const service=v.scenario==='poor-maintenance'?60:95; const safety=90; const total=Math.round(maintenance*.3+mileage*.2+damage*.2+battery*.15+service*.1+safety*.05); return {total, breakdown:{maintenance,mileage,damage,battery,service,safety}, algorithmVersion:'1.0.0'};}
export function valuation(v:Vehicle,score:number){const base=v.model==='T10X'?1750000:1900000; const value=Math.round((base+(v.modelYear-2025)*85000-v.currentMileageKm*4+(score-80)*3500)/1000)*1000; return {currency:'TRY',label:'PoC Estimated Market Value',estimatedValue:value,range:{min:value-55000,max:value+55000},confidence:Math.max(40,Math.min(95,Math.round(score*.88))),algorithmVersion:'1.0.0'};}
export const wallet=(value:string)=>{if(!isAddress(value)) throw new Error('INVALID_WALLET'); return value.toLowerCase();};
export { verifyMessage };
