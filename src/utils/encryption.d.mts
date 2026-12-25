import type {BackupContainer,BackupPayload} from './backup-core.mjs';
interface Options {expectedAppId:string;expectedSchemaVersion:string;requiredSections:string[];maxPlaintextBytes?:number;maxBytes?:number}
export const MAX_PLAINTEXT_BYTES:number;
export function encryptBackup(text:string,password:string,opts:Options):Promise<string>;
export function decryptBackup(text:string,password:string,opts:Options):Promise<{container:BackupContainer;payload:BackupPayload}>;
