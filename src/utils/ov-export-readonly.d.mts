import type {BackupContainer} from './backup-core.mjs';
export const OV_SCHEMA:string;
export const OV_TABLES:readonly string[];
export const OV_SECTIONS:readonly string[];
export const OV_OPTIONS:{expectedAppId:string;expectedSchemaVersion:string;requiredSections:string[]};
export function captureLocalReadOnly(connection:IDBDatabase):Promise<unknown>;
export function exportOVReadOnly(dexie:unknown,appVersion:string):Promise<{container:BackupContainer;summary:{tables:number;rows:number;counters:number;undefinedProperties:number;embeddedFiles:number;externalOrUnverified:number;sha256:string}}>;
export function ovExportFilename(now?:Date,id?:string):string;
