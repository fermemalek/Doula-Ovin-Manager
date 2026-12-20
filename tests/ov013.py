"""Check field tools in a fresh, isolated Chromium profile."""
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
    p.evaluate("""()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('DoulaOvinDB')
      req.onsuccess=()=>{
        const tx=req.result.transaction(['animals','pesees'],'readwrite')
        const date=new Date(Date.now()-6*86400000).toISOString().slice(0,10)
        const animal={id:'QA13',statut:'stock',sexe:'male',origine:'naissance',date_naissance:date,date_arrivee:date,poids_initial:4,etat_sante:'sain',race:'QA'}
        tx.objectStore('animals').put(animal)
        tx.objectStore('animals').put({...animal,id:'QA14',statut:'decede',date_deces:date,cause_deces:'Note originale'})
        tx.objectStore('pesees').put({animal_id:'QA13',type_pesee:'P0',poids:4,date_pesee:date})
        tx.oncomplete=()=>resolve(true)
        tx.onerror=reject
      }
    })""")
    import re
    def verify(label):
        p.get_by_text(label,exact=False).first.wait_for()
        body=p.locator('body').inner_text()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), label
        if p.evaluate('document.documentElement.lang') == 'ar':
            assert not re.search(r'Brouillon|Marquer vérifiée|Registre des animaux|Numéro de boucle|Valider les modifications|Enregistrer un acte|Afficher les fiches|Mes Rappels|Pesée P|Son de blé|Animaux distincts|Aucune remarque',body),label
        print(label,sorted(set(re.findall(r'[a-zA-ZÀ-ÿ]{4,}',body)))[:60],p.evaluate("document.documentElement.scrollWidth-innerWidth"))
    for width in [360,1366]:
        p.set_viewport_size({'width':width,'height':800})
        p.reload()
        click('البيطري')
        click('الأمراض')
        verify('نفوق مفاجئ')
        if width==1366:
            cards=p.get_by_text('تحديد كمراجعة',exact=True)
            assert cards.count()==30
            for index in range(30):
                card=cards.nth(index).locator('../..')
                card.locator('p').first.click()
                assert 'الفحوصات' in card.inner_text()
                assert 'Examen clinique' not in card.inner_text()
                card.locator('p').first.click()
        search=p.get_by_placeholder('ابحث بالعربية',exact=False)
        search.fill('خراجات')
        verify('تورم العقد اللمفاوية')
        assert 'نفوق مفاجئ' not in p.locator('body').inner_text()
        p.get_by_text('تورم العقد اللمفاوية',exact=False).first.click()
        verify('الفحوصات')
        click('المنتجات')
        verify('إيفرمكتين')
        click('+ منتج')
        with p.expect_event('dialog') as message:
            p.once('dialog',lambda dialog: dialog.dismiss())
            click('حفظ المنتج')
        assert message.value.message=='الاسم التجاري والمادة الفعالة إلزاميان.'
        click('إغلاق')
        p.get_by_placeholder('ابحث عن المنتج',exact=False).fill('إيفر')
        assert p.get_by_text('تعديل',exact=True).count()==1
        click('تعديل')
        verify('حفظ التعديلات')
        click('السجل')
        verify('عتبة التنبيه')
        assert p.locator('bdi[dir=ltr]').filter(has_text='0 / 1').count()
        p.locator('select').last.select_option('QA13')
        verify('الملف البيطري')
        click('النفوق')
        verify('Note originale')
        click('استكمال أو تصحيح بيانات النفوق')
        verify('تأكيد التصحيح')
        p.reload()
        click('معلومات القطيع')
        click('QA13')
        verify('حفظ التعديلات')
        p.reload()
        click('مصنع التركيبات (المركزات)')
        verify('نخالة القمح')
        p.reload()
        click('التذكيرات')
        verify('وزن P30')
        verify('وزن P90')
        p.reload()
        click('FR')
        click('Vétérinaire')
        click('Produits')
        verify('Bibliothèque Produits')
        p.reload()
        click('عربي')
    for title in ['ولادة جديدة','متابعة النمو (P30/P90)','عرض المجموعات','إنشاء مجموعة','مخزون الأعلاف وإيواء الحيوانات','الملاحظات','الإحصائيات','شراء جديد','المهام اليومية']:
        p.reload()
        click(title)
        p.wait_for_timeout(300)
        body=p.locator('body').inner_text()
        assert body.strip() and 'مرحباً، المربي' not in body
        print(title,body[:48],sorted(set(re.findall(r'[a-zA-ZÀ-ÿ]{4,}',body)))[:28])
