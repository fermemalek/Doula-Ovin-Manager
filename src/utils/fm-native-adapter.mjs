/** Inject Capacitor registerPlugin; do not import plugin on Web or request permission automatically. */
export function createFmNativeAdapter(registerPlugin){
 const native=registerPlugin('FmAlarm');
 return {
  capabilities:()=>native.capabilities(),
  async listManaged(){
   const result=await native.listManaged();
   if(result?.status!=='journal-only'||!Array.isArray(result.rows))throw Error('FM native journal unavailable: '+result?.status);
   const rows=result.rows.map(r=>{
    if(!r||typeof r.appId!=='string'||typeof r.title!=='string'||!Number.isSafeInteger(r.triggerAtMs)||
      !['exact','approximate'].includes(r.requestedMode)||!['exact','approximate'].includes(r.actualMode)||
      !['requestedUrgent','urgent','silent'].every(k=>typeof r[k]==='boolean'))throw Error('FM native journal incomplete');
    return {...r,dueAt:new Date(r.triggerAtMs).toISOString(),mode:r.requestedMode,approved:true,status:'scheduled',
      state:'ready',visibility:'private',lockscreenTitle:'Rappel Ferme Malek'};
   });
   return {status:'journal-only',rows};
  }, // journal only, not proof native alarm exists
  async schedule(row){
   const triggerAtMs=Date.parse(row.dueAt);
   const result=await native.schedule({...row,triggerAtMs});
   if(result.status!=='scheduled'||!['exact','approximate'].includes(result.mode))throw Error('FM native alarm: '+result.status);
   return {mode:result.mode,cleanupPending:!!result.cleanupPending};
  },
  async cancel(row){
   const result=await native.cancel(row);
   if(!['cancelled','absent'].includes(result.status))throw Error('FM native cancel: '+result.status);
  },
 };
}
