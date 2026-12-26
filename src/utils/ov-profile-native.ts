import {Capacitor,registerPlugin} from '@capacitor/core';
const EXPECTED='com.doula.ovin.testsim.profile.c14';
interface Result {status:string;packageId:string;processName:string;pid:number;internetDenied:boolean;singleActivityLease:boolean;api:number;webviewPackage?:string;webviewVersion?:string}
const Native=registerPlugin<{acquire():Promise<Result>;assertHeld():Promise<{held:boolean;packageId:string;pid:number}>}>('FmProfileQualification');
let certified:Result|null=null;
export async function qualifyProfileRuntime(){
 if(Capacitor.isNativePlatform()){
  if(Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('FmProfileQualification'))throw Error('Pont Android de qualification indisponible');
  const q=await Native.acquire();
  if(q.status!=='qualified-test'||q.packageId!==EXPECTED||q.processName!==EXPECTED||q.internetDenied!==true||q.singleActivityLease!==true||!Number.isSafeInteger(q.pid)||q.pid<=0||q.api<28)throw Error('Qualification Android refusée');
  certified=q;
 }else if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('Recette Web loopback uniquement');
 if(!isSecureContext||!crypto.subtle||typeof indexedDB.databases!=='function'||!navigator.locks)throw Error('WebCrypto/IndexedDB/Web Locks requis : aucun fallback');
 return certified??{status:'qualified-web-loopback'};
}
export function qualifiedNativeProfile(){return certified!==null;}

export async function assertNativeProfileHeld(){if(!Capacitor.isNativePlatform())return;if(!certified)throw Error('Native non certifié');const r=await Native.assertHeld();if(r.held!==true||r.packageId!==EXPECTED||r.pid!==certified.pid)throw Error('Lease native perdue');}
