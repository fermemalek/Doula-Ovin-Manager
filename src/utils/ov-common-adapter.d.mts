import type Dexie from 'dexie';
import type {BackupContainer,BackupPayload} from './backup-core.mjs';
export const OV_SCHEMA:string;
export const OV_SECTIONS:string[];
export function schemaOf(db:Dexie):Promise<Record<string,unknown>>;
export function exportOV(db:Dexie):Promise<BackupContainer>;
export function previewOV(container:BackupContainer,schema:Record<string,unknown>):Promise<BackupPayload>;
