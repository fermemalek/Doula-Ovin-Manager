async()=>{
const {db}=await import('/src/db.ts')
const {restoreFullDatabaseBackup:restore,exportFullDatabaseBackup:backup}=await import('/src/utils/backupRestore.ts')
const {registerAnimalStayAtomic:stay,restituteAnimalStayAtomic:leave}=await import('/src/stock/boardingEngine.ts')
const {saveFeedProductAtomic:product,recordFeedEntryAtomic:buy,recordFeedOutflowAtomic:feed}=await import('/src/stock/feedStockEngine.ts')
const {updateAnimalAndAssignLotAtomic:edit}=await import('/src/utils/lotAssignment.ts')
const {computeEweCareer:career}=await import('/src/utils/reproductiveStats.ts')
const {validAnimalDate}=await import('/src/utils/gestation.ts')
const results=[]
function check(ok,label){if(!ok)throw Error(label);results.push(label)}
async function refused(fn,label){let rejected=false;try{await fn()}catch{rejected=true}check(rejected,label)}
const date='2020-01-01',end='2020-01-10'
const a={id:'A',statut:'stock',date_naissance:date,date_creation:date,sexe:'femelle',poids_initial:35,origine:'naissance'}
await db.animals.add(a)
await refused(()=>edit('A','A',{date_sevrage:'2019-12-31'}),'sevrage avant naissance')
check(!validAnimalDate('2019-12-31',date)&&!validAnimalDate('2020-02-31',date),'date pesée')
await edit('A','A',{est_gestante:true,gestation_mode:'duree_inconnue'})
await edit('A','A',{est_gestante:true,gestation_mode:'duree_inconnue'})
check(await db.gestations.count()===1,'gestation unique')
const r=career('M',[{...a,id_mere:'M',statut:'decede',date_sevrage:'2020-03-01',date_deces:'2020-03-16'}],[],[],[])
check(r.totals.sevres===1&&r.totals.decesAvantSevrage===0,'J60 J75')
await db.lots.add({nom:'X',animal_ids:['A'],type:'reproduction'})
await stay({animalId:'A',stayId:'S',typePropriete:'heberge_pension',proprietaireNom:'P',dateEntree:date})
await product({id:'X',nom:'X',unite_base:'kg'})
await buy({productId:'X',typeEntree:'achat',dateEntree:date,quantite:500,prixUnitaireDzd:54})
const meal={productId:'X',dateMouvement:'2020-01-08',quantite:0.8,lotId:1,beneficiaireAnimalIds:['A']}
await refused(()=>feed({...meal,beneficiaireAnimalIds:[]}),'lot vide')
await feed({...meal,movementId:'matin'})
await leave('S',end)
check((await db.animals.get('A')).statut==='restitue'&&(await db.lots.get(1)).animal_ids.length===0,'restitution')
await feed({...meal,movementId:'soir'})
check((await db.boarding_allocations.toArray()).reduce((n,a)=>n+a.cout_fige_dzd,0)===86.4,'repas antidaté')
await refused(()=>feed({...meal,dateMouvement:'2020-01-11'}),'après retour')
const data=await backup()
for(const tables of [{},{animals:[a]},{...data.tables,animals:[]},{...data.tables,animals:[a,a]}]){
 await refused(()=>restore({...data,tables}),'refus import invalide')
 check(await db.animals.count()===1&&await db.boarding_allocations.count()===2,'base intacte')
}
await restore(data)
check(await db.animals.count()===1&&await db.boarding_allocations.count()===2,'restauration complète')
return results
}
