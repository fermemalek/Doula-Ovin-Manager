import type { OVCommonRow } from './ov-notification-adapter.mjs';
export interface Capabilities {status:string; appId?:string; notifications?:boolean; exact?:boolean; unknownState?:boolean}
export interface NativeJournal {status:'journal-only'; rows:OVCommonRow[]}
export interface OVNativeAdapter {
 capabilities():Promise<Capabilities>;
 listManaged():Promise<NativeJournal>;
 schedule(row:Pick<OVCommonRow,'appId'|'key'|'id'|'revision'|'dueAt'|'title'|'silent'|'urgent'|'requestedUrgent'|'mode'|'approved'|'status'>):Promise<{mode:'exact'|'approximate';cleanupPending:boolean}>;
 cancel(row:Pick<OVCommonRow,'appId'|'key'|'id'>):Promise<void>;
}
export function createFmNativeAdapter(registerPlugin:(name:string)=>unknown):OVNativeAdapter;
