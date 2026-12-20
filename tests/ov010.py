"""Run with the local Vite server and a fresh Playwright context only."""
def swap_test(context, url):
    a, b = context.new_page(), context.new_page()
    for tab in (a, b):
        tab.goto(url)
    a.evaluate("""async()=>{
      const {db}=await import('/src/db.ts')
      await db.animals.bulkAdd(['qaA','qaB','qaC'].map((id,i)=>({id,statut:'reproduction',etat_sante:i===2?'quarantaine':'sain'})))
      const lot_id=await db.lots.add({nom:'QA',type:'reproduction',animal_ids:['qaA','qaB','qaC'],effectif_N:3})
      const plan={lot_id,heure_debut:'08:00',nom_fourrage:'Paille',nom_formule:'Mix',qte_foin_session_kg:2,qte_concentre_session_g:1000}
      plan.id=await db.feeding_plans.add(plan)
      const {groupById}=await import('/src/quarantine.ts')
      const {buildFeedingInstancesForDate:build,completeFeedingTaskAtomic:done}=await import('/src/tasks/taskScheduler.ts')
      window.readMeal=async()=>build(plan,await groupById(lot_id),new Date(),new Map(),Date.now())[0]
      window.oldMeal=await readMeal()
      const {readReminders}=await import("/src/reminderEngine.ts")
      window.reminderIds=async()=> (await readReminders()).find(r=>r.feedTaskKey===oldMeal.taskKey)?.feedRecipientIds
      window.beforeIds=await reminderIds()
      window.finish=m=>done(m.taskKey,m.planId,'QA',m.scheduledAt.toISOString(),false,m.detailTotal,m.detailParAnimal,false,m.recipientIds)
      window.historyRows=()=>db.task_logs.where('task_key').equals(oldMeal.taskKey).toArray()
    }""")
    b.evaluate("""async()=>{
      const {setHealth}=await import('/src/quarantine.ts')
      await setHealth('qaB','quarantaine')
      await setHealth('qaC','sain',true)
    }""")
    assert a.evaluate("async()=>oldMeal.detailTotal===(await readMeal()).detailTotal")
    assert a.evaluate("beforeIds") == ["qaA","qaB"]
    assert a.evaluate("reminderIds()") == ["qaA","qaC"]
    assert not a.evaluate("finish(oldMeal)"), "Stale meal accepted"
    assert not a.evaluate("historyRows()")
    assert a.evaluate("async()=>finish(await readMeal())")
    assert not a.evaluate("async()=>finish(await readMeal())")
    b.evaluate("async()=>{const {setHealth}=await import('/src/quarantine.ts');await setHealth('qaA','quarantaine')}")
    rows=a.evaluate('historyRows()')
    assert len(rows)==1 and sorted(rows[0]['animal_ids_snapshot'])==['qaA','qaC']
    print('PASS swap across tabs, no stale log, correct retry, duplicate refused, stable history')
