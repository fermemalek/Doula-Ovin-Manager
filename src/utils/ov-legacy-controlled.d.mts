export function analyzeLegacy(bytes:Uint8Array,schema:Record<string,unknown>):Promise<{availableTables:number;reason:string;tableAudit:{table:string;status:string;rows:number|null}[]}>;
