export interface BackupContainer {format:string;payloadJson:string;manifest:{sha256:string;byteLength:number;counts:Record<string,number>}}
export interface BackupPayload {appId:string;schemaVersion:string;createdAt:string;sections:Record<string,unknown[]>}
export function parseBackupJson(text:string,options?:{maxEnvelopeBytes?:number}):BackupContainer;
