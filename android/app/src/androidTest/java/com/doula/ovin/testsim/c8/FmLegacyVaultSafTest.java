package com.doula.ovin.testsim.c8;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import com.doula.agrimanager.MainActivity;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** No real input, no seeding/removal of business data, only packaged fixture and dedicated vault. */
@RunWith(AndroidJUnit4.class)
public class FmLegacyVaultSafTest {
  private static final String PW="FICTIF-LEGACY-C8-test-2026", PKG="com.doula.ovin.testsim.c8";
  private static final String STATUS="document.querySelector('#ov-legacy-status')?.textContent||''";
  private static String eval(ActivityScenario<MainActivity> s,String js)throws Exception{
    AtomicReference<String> value=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
    s.onActivity(a->{if(a.getBridge()==null||a.getBridge().getWebView()==null){value.set("null");done.countDown();return;}a.getBridge().getWebView().evaluateJavascript(js,v->{value.set(v);done.countDown();});});
    assertTrue("WebView JS timeout",done.await(10,TimeUnit.SECONDS));return value.get();
  }
  private static void waitTrue(ActivityScenario<MainActivity> s,String expr,String label)throws Exception{
    long until=SystemClock.elapsedRealtime()+45000;
    while(SystemClock.elapsedRealtime()<until){try{if("true".equals(eval(s,expr)))return;}catch(IllegalStateException transientActivity){}SystemClock.sleep(300);}
    String detail;try{detail=eval(s,STATUS);}catch(Exception e){detail="Activity unavailable";}fail(label+" : "+detail);
  }
  private static String quote(String x){return org.json.JSONObject.quote(x);}
  private static void status(ActivityScenario<MainActivity> s,String expected)throws Exception{waitTrue(s,"("+STATUS+").includes("+quote(expected)+")","Statut attendu "+expected);}
  private static void click(ActivityScenario<MainActivity> s,String id)throws Exception{
    waitTrue(s,"!!document.querySelector('#"+id+"')&&!document.querySelector('#"+id+"').disabled","Bouton "+id);
    assertEquals("true",eval(s,"(()=>{document.querySelector('#"+id+"').click();return true})()"));
  }
  private static void password(ActivityScenario<MainActivity> s,String p,boolean both)throws Exception{
    assertEquals("true",eval(s,"(()=>{document.querySelector('#ov-legacy-password').value="+quote(p)+";"+(both?"document.querySelector('#ov-legacy-confirm').value="+quote(p)+";":"")+"return true})()"));
  }
  private static void picker(UiDevice d){assertTrue("SAF DocumentsUI absent",d.wait(Until.hasObject(By.pkg(Pattern.compile("com\\.(google\\.android|android)\\.documentsui"))),15000));}
  private static void save(UiDevice d){
    UiObject2 b=d.wait(Until.findObject(By.text(Pattern.compile("(?i)^save$|^enregistrer$"))),15000);
    if(b==null)b=d.findObject(By.res(Pattern.compile(".*:id/action_menu_save")));assertNotNull("Bouton Save DocumentsUI absent",b);b.click();
  }
  private static void stats(ActivityScenario<MainActivity> s)throws Exception{
    waitTrue(s,"Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات'))","Accueil réel");
    eval(s,"(()=>{Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات')).click();return true})()");
    waitTrue(s,"!!document.querySelector('#ov-legacy-test-panel')&&!!document.querySelector('#ov-backup-saf-open')","Coffre test et SAF chiffré initial présents");
  }
  private static String sourceHash(ActivityScenario<MainActivity> s)throws Exception{
    // Never return any business values to the instrumentation; only hash all native stores.
    eval(s,"(()=>{window.__fmLegacySource='pending';const r=indexedDB.open('DoulaOvinDB');r.onupgradeneeded=()=>{r.transaction.abort();window.__fmLegacySource='fail'};r.onerror=()=>window.__fmLegacySource='fail';r.onsuccess=()=>{const d=r.result;try{const names=Array.from(d.objectStoreNames).sort(),tx=d.transaction(names,'readonly'),v={};for(const n of names){const q=tx.objectStore(n).getAll();q.onsuccess=()=>{v[n]=q.result}}tx.oncomplete=async()=>{d.close();try{const bytes=new TextEncoder().encode(JSON.stringify(names.map(n=>[n,v[n]])));const h=await crypto.subtle.digest('SHA-256',bytes);window.__fmLegacySource=Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('')}catch{window.__fmLegacySource='fail'}};tx.onabort=()=>{d.close();window.__fmLegacySource='fail'}}catch{d.close();window.__fmLegacySource='fail'}};return true})()");
    waitTrue(s,"/^[a-f0-9]{64}$/.test(window.__fmLegacySource||'')","Instantané source lecture seule");return eval(s,"window.__fmLegacySource");
  }
  private static void select(ActivityScenario<MainActivity> s,String name)throws Exception{
    assertEquals("true",eval(s,"(()=>{const el=document.querySelector('#ov-legacy-vault-name');el.value="+quote(name)+";el.dispatchEvent(new Event('change',{bubbles:true}));return !!el.value})()"));
  }
  private static void inventory(ActivityScenario<MainActivity> s)throws Exception{
    waitTrue(s,"Array.from(document.querySelectorAll('#ov-legacy-inventory li')).some(x=>x.textContent.includes('animals: missing-unknown (INCONNU)'))&&Array.from(document.querySelectorAll('#ov-legacy-inventory li')).some(x=>x.textContent.includes('pesees: explicit-empty-unverified (0)'))&&Array.from(document.querySelectorAll('#ov-legacy-inventory li')).some(x=>x.textContent.includes('health_records: quarantine-unresolved-relation (2)'))","Inventaire historique distingué");
  }
  private static void atRest(ActivityScenario<MainActivity> s,String name)throws Exception{
    eval(s,"(()=>{window.__fmVaultInspect='pending';const r=indexedDB.open("+quote(name)+");r.onupgradeneeded=()=>{r.transaction.abort();window.__fmVaultInspect='fail'};r.onerror=()=>window.__fmVaultInspect='fail';r.onsuccess=()=>{const d=r.result;try{if(Array.from(d.objectStoreNames).join(',')!=='vault')throw Error();const tx=d.transaction('vault','readonly'),q=tx.objectStore('vault').getAll();q.onsuccess=()=>{try{const rows=q.result,h=JSON.parse(rows[0].ciphertext),wire=JSON.stringify(rows);window.__fmVaultInspect=rows.length===1&&Object.keys(rows[0]).sort().join(',')==='ciphertext,id'&&h.format==='FM_BACKUP_ENCRYPTED_V1'&&h.schemaVersion==='ov-legacy-documentary-vault-v1'&&!['FICTIF_HISTORIQUE','health_records','sourceSha256','animal_ids',"+quote(PW)+"].some(x=>wire.includes(x))?'ok':'fail'}catch{window.__fmVaultInspect='fail'}};tx.oncomplete=()=>d.close();tx.onabort=()=>{d.close();window.__fmVaultInspect='fail'}}catch{d.close();window.__fmVaultInspect='fail'}};return true})()");
    waitTrue(s,"window.__fmVaultInspect==='ok'","IDB réelle uniquement ciphertext");
  }
  @Test public void exactFixtureSafEncryptedVaultAfterNewWebView()throws Exception{
    Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();assertEquals(PKG,c.getPackageName());
    assertEquals(PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission(Manifest.permission.INTERNET,PKG));
    UiDevice d=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());String before,name;
    try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
      stats(s);before=sourceHash(s);
      assertEquals("true",eval(s,"document.querySelector('#ov-legacy-vault-name').options.length===1"));
      click(s,"ov-legacy-create-fixture");picker(d);d.pressBack();status(s,"Création fictive annulée");
      click(s,"ov-legacy-create-fixture");picker(d);save(d);status(s,"enregistré et relu intégralement");
      // Old chiffré-only SAF must reject the clear fictitious fixture, not silently switch pathways.
      click(s,"ov-backup-saf-open");picker(d);UiObject2 wrongPath=d.wait(Until.findObject(By.text(Pattern.compile("FM-OV-V15-FICTIF-C8( \\([0-9]+\\))?\\.json"))),20000);
      assertNotNull("Fixture locale pour refus chemin chiffré",wrongPath);wrongPath.click();
      waitTrue(s,"(document.querySelector('#ov-backup-status')?.textContent||'').includes('REFUS')||(document.querySelector('#ov-backup-status')?.textContent||'').includes('رفض')","Bridge chiffré initial refuse V15 clair");
      click(s,"ov-legacy-open-fixture");picker(d);d.pressBack();status(s,"Sélection fictive annulée");
      click(s,"ov-legacy-open-fixture");picker(d);UiObject2 item=d.wait(Until.findObject(By.text(Pattern.compile("FM-OV-V15-FICTIF-C8( \\([0-9]+\\))?\\.json"))),20000);
      assertNotNull("Fixture locale exacte introuvable",item);item.click();status(s,"V15 FICTIF : aperçu lecture seule");inventory(s);
      assertEquals("true",eval(s,"document.querySelector('#ov-legacy-extract').disabled"));
      click(s,"ov-legacy-approve");password(s,PW,true);click(s,"ov-legacy-extract");status(s,"COFFRE FICTIF CHIFFRÉ créé et relu");
      name=new org.json.JSONArray("["+eval(s,"document.querySelector('#ov-legacy-vault-name').value")+"]").getString(0);
      assertTrue(name.matches("DoulaOvinLegacyVault-[a-f0-9-]{36}"));atRest(s,name);assertEquals(before,sourceHash(s));
      eval(s,"(()=>{window.__fmLegacyRuntime='old';return true})()");
    }
    try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
      stats(s);assertEquals("false",eval(s,"typeof window.__fmLegacyRuntime!=='undefined'"));assertEquals(before,sourceHash(s));
      waitTrue(s,"Array.from(document.querySelector('#ov-legacy-vault-name').options).some(x=>x.value==="+quote(name)+")","Coffre persistant");
      select(s,name);password(s,"FICTIF-MAUVAISE-CLE-2026",false);click(s,"ov-legacy-unlock");status(s,"REFUS");assertEquals("false",eval(s,"!!document.querySelector('#ov-legacy-inventory')"));
      password(s,PW,false);click(s,"ov-legacy-unlock");status(s,"COFFRE FICTIF RELU : brut SHA vérifié");inventory(s);atRest(s,name);
      assertEquals("true",eval(s,"document.querySelector('#ov-legacy-delete').disabled"));
      click(s,"ov-legacy-delete-approve");click(s,"ov-legacy-delete");status(s,"Coffre sélectionné supprimé");assertEquals(before,sourceHash(s));
      assertEquals("true",eval(s,"document.querySelector('#ov-legacy-vault-name').options.length===1"));
      eval(s,"(()=>{window.__fmVaultGone='pending';indexedDB.databases().then(ds=>window.__fmVaultGone=ds.some(x=>x.name==="+quote(name)+")?'fail':'ok');return true})()");
      waitTrue(s,"window.__fmVaultGone==='ok'","Suppression DB isolée uniquement");
    }
  }
}
