import type Dexie from 'dexie';
export function cleanCompleteRecord(table:string,input:unknown,onOmit?:(path:string)=>void):unknown;
export function rawCensus(connection:IDBDatabase,options?:{maxRows?:number}):Promise<{rows:Record<string,{rows:number;dirtyRows:number;optionalUndefined:number;invalidRows:number}>;total:number;dirtyRows:number;invalidRows:number;writesCommitted:false}>;
export function installTestJsonWrites(dexie:Dexie,authorized:boolean):void;
export function enableCleanWrites(dexie:Dexie):ReturnType<typeof rawCensus>;
