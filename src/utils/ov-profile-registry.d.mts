export function bootProfileName():string;
export function setBootProfileName(name:string):void;
export function readRegistry():Promise<any>;
export function withProfileLock<T>(mode:'shared'|'exclusive',fn:(lock:Lock)=>T|Promise<T>):Promise<T>;
export function casRegistry(old:any,next:any):Promise<any>;
export function assertExclusiveProfileLock():void;
