"""Check language defaults in a fresh, isolated Chromium profile."""
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
    p=browser.new_page(viewport={'width':360,'height':800},locale='fr-FR')
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:4718/') else r.abort())
    p.set_default_timeout(3000)
    p.on('pageerror',lambda e:print(e))
    def click(label): p.get_by_text(label,exact=True).first.click()
    def check(lang,dir):
        p.locator(f'html[lang="{lang}"][dir="{dir}"] #root > *').first.wait_for()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.goto('http://127.0.0.1:4718/')
    check('ar','rtl')
    print(p.locator('body').inner_text()[:360])
    click('FR')
    p.reload()
    check('fr','ltr')
    click('عربي')
    p.reload()
    check('ar','rtl')
    click('البيطري')
    click('الإبلاغ')
    check('ar','rtl')
    print(p.locator('body').inner_text()[:550])
    p.get_by_text('تأكيد البلاغ الصحي',exact=False).first.wait_for()
    p.reload()
    p.evaluate("""()=> new Promise((yes,no)=>{
      const req=indexedDB.open('DoulaOvinDB')
      req.onsuccess=()=>{
        const tx=req.result.transaction(['animals','lots','feeding_plans'],'readwrite')
        tx.objectStore('animals').put({id:'A',statut:'reproduction',etat_sante:'sain',poids_initial:55})
        tx.objectStore('lots').put({id:1,nom:'QA',type:'reproduction',animal_ids:['A'],effectif_N:1})
        tx.objectStore('feeding_plans').put({id:1,lot_id:1,lot_nom:'QA',heure_debut:'08:00',nom_fourrage:'تبن',nom_formule:'علف',qte_foin_session_kg:2,qte_concentre_session_g:1000,intervalle_h:6})
        tx.oncomplete=()=>yes(true)
        tx.onerror=no
      }
    })""")
    click('المهام اليومية')
    for label in ['🟢 تأكيد توزيع العلف','🟠 تأجيل','🔴 مشكلة','⚪ تعديل']:
        p.get_by_text(label,exact=True).first.wait_for()
    check('ar','rtl')
    print(p.locator('body').inner_text()[:260])
    print('PASS')
