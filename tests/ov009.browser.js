async()=>{
const {db}=await import('/src/db.ts')
const {setHealth,groupById}=await import('/src/quarantine.ts')
const {createVetCaseAtomic:declare,updateCaseDiagnosticStatusAtomic:heal}=await import('/src/vet/vetDeclarationEngine.ts')
const {updateAnimalAndAssignLotAtomic:edit}=await import('/src/utils/lotAssignment.ts')
const {buildFeedingInstancesForDate:build,completeFeedingTaskAtomic:complete}=await import('/src/tasks/taskScheduler.ts')
const {saveFeedProductAtomic:product,recordFeedEntryAtomic:buy,recordFeedOutflowAtomic:feed}=await import('/src/stock/feedStockEngine.ts')
const results=[]
function check(x,label){if(!x)throw Error(label);results.push(label)}
async function reject(f,label){let rejected=false;try{await f()}catch{rejected=true}check(rejected,label)}
const date='2020-01-01'
await product({id:'QA',nom:'QA',unite_base:'kg'})
await buy({productId:'QA',typeEntree:'achat',dateEntree:date,quantite:500,prixUnitaireDzd:54})
for(const type of ['reproduction','engraissement']){
 const [a,b,c]=[0,1,2].map(i=>type+i)
 for(const id of [a,b,c])await db.animals.add({id,statut:'stock',poids_initial:55,sexe:type==='reproduction'?'femelle':'male',etat_sante:'sain'})
 const l=await db.lots.add({nom:type,type,animal_ids:[],effectif_N:0})
 for(const id of [a,b])await edit(id,id,{statut:type},l)
 const plan={lot_id:l,effectif_N:2,heure_debut:'08:00',nom_fourrage:'Paille',nom_formule:'Mix',qte_foin_session_kg:2,qte_concentre_session_g:1000}
 plan.id=await db.feeding_plans.add(plan)
 const tasks=async()=>build(plan,await groupById(l),new Date(),new Map(),Date.now())
 const old=(await tasks())[0]
 check(old.effectif===2 && old.detailTotal.startsWith('4.0'),type)
 const {vetCase:v}=await declare({titre:a,dateDebut:date,cibleType:'lots',selectedLotIds:[l],excludedAnimalIds:[b],quarantaine:true})
 const current=await tasks()
 check(current[0].effectif===1 && current[0].detailTotal.startsWith('2.0') && current[1].effectif===1,'ration réduite')
 check(!await complete(old.taskKey,plan.id,'test',old.scheduledAt.toISOString(),false,old.detailTotal,old.detailParAnimal,false,old.recipientIds),'repas obsolète')
 const meal={productId:'QA',dateMouvement:date,quantite:0.8,beneficiaireAnimalIds:[a]}
 await reject(()=>feed({...meal,lotId:l}),'sortie collective')
 await feed(meal)
 await setHealth(c,'quarantaine')
 await reject(()=>edit(c,c,{statut:type},l),'affectation')
 await setHealth(b,'quarantaine')
 check(!(await tasks()).length,'lot entièrement isolé')
 await heal(v.id,v.statut_diagnostic,'test','gueri')
 await declare({titre:'second',dateDebut:date,cibleType:'individuel',selectedAnimalIds:[a],quarantaine:false})
 await reject(()=>setHealth(a,'sain'),'levée implicite')
 check((await db.animals.get(a)).etat_sante==='quarantaine','isolement maintenu')
 await setHealth(a,'sain',true)
 check((await groupById(l)).animal_ids.join()===a && (await db.animals.get(a)).historique_quarantaine.length===2,'retour daté')
 await setHealth(b,'malade',true)
 check((await tasks())[0].effectif===2,'maladie seule')
}
return results
}
