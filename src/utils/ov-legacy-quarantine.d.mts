export interface HistoricalReport {kind:string;sourceSha256:string;sourceBytes:number;productionRestore:false;mergeAllowed:false;nativeCounters:string;eligible:boolean;reason:string;tableAudit:{table:string;status:string;rows:number|null}[];extra:string[];issues:unknown[]}
export function analyzeHistorical(input:Uint8Array,schema:Record<string,unknown>):Promise<HistoricalReport>;
export function listQuarantines():Promise<string[]>;
export function inspectQuarantine(name:string,password:string):Promise<{meta:{kind:string;productionRestore:false;mergeAllowed:false;report:HistoricalReport;original:Uint8Array;expiresAt:string};sections:{name:string;status:string;value:unknown}[]}>;
export function extractHistorical(o:{input:Uint8Array;schema:Record<string,unknown>;expectedSourceSha256:string;approved:boolean;testSandbox:boolean;password:string}):Promise<{name:string;sourceSha256:string;kind:string;sections:number;expiresAt:string;productionRestore:false;mergeAllowed:false}>;
export function deleteQuarantine(name:string,o:{approved:boolean;confirmName:string;testSandbox:boolean}):Promise<void>;
