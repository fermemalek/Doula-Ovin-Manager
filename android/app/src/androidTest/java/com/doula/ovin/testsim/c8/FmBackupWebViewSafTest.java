package com.doula.ovin.testsim.c8;
import android.os.SystemClock;
import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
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

@RunWith(AndroidJUnit4.class)
public class FmBackupWebViewSafTest {
  private static final String PW="FICTIF-SAF-C8-test-123";
  private static final String STATUS="document.querySelector('#ov-backup-status')?.textContent||''";
  private static String eval(ActivityScenario<MainActivity> s,String js)throws Exception{
    AtomicReference<String> value=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
    s.onActivity(a->{if(a.getBridge()==null||a.getBridge().getWebView()==null){value.set("null");done.countDown();return;}a.getBridge().getWebView().evaluateJavascript(js,v->{value.set(v);done.countDown();});});
    assertTrue("WebView JS timeout",done.await(10,TimeUnit.SECONDS));return value.get();
  }
  private static void waitTrue(ActivityScenario<MainActivity> s,String expr,String label)throws Exception{long until=SystemClock.elapsedRealtime()+45000;while(SystemClock.elapsedRealtime()<until){try{if("true".equals(eval(s,expr)))return;}catch(IllegalStateException transientActivity){}SystemClock.sleep(300);}String detail;try{detail=eval(s,STATUS);}catch(Exception ex){detail="Activity unavailable";}fail(label+" : "+detail);}
  private static void status(ActivityScenario<MainActivity> s,String fr,String ar)throws Exception{waitTrue(s,"("+STATUS+").includes("+org.json.JSONObject.quote(fr)+")||("+STATUS+").includes("+org.json.JSONObject.quote(ar)+")","Statut attendu "+fr);}
  private static void click(ActivityScenario<MainActivity> s,String id)throws Exception{waitTrue(s,"!!document.querySelector('#"+id+"')&&!document.querySelector('#"+id+"').disabled","Bouton "+id);assertEquals("true",eval(s,"(()=>{document.querySelector('#"+id+"').click();return true})()"));}
  private static void password(ActivityScenario<MainActivity> s,String p,boolean confirm)throws Exception{String q=org.json.JSONObject.quote(p);assertEquals("true",eval(s,"(()=>{document.querySelector('#ov-backup-password').value="+q+";"+(confirm?"document.querySelector('#ov-backup-confirm').value="+q+";":"")+"return true})()"));}
  private static void picker(UiDevice d){assertTrue("SAF DocumentsUI réel absent",d.wait(Until.hasObject(By.pkg(Pattern.compile("com\\.(google\\.android|android)\\.documentsui"))),15000));}
  private static void save(UiDevice d){UiObject2 b=d.wait(Until.findObject(By.text(Pattern.compile("(?i)^save$|^enregistrer$"))),15000);if(b==null)b=d.findObject(By.res(Pattern.compile(".*:id/action_menu_save")));assertNotNull("Bouton Save DocumentsUI absent",b);b.click();}
  @Test public void encryptedSafThroughRealWebViewAndIndependentRestore()throws Exception{
    assertEquals("com.doula.ovin.testsim.c8",InstrumentationRegistry.getInstrumentation().getTargetContext().getPackageName());
    Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
    assertEquals("APK doit être incapable de réseau",PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission(Manifest.permission.INTERNET,c.getPackageName()));
    String archiveName;
    UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
    try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
      waitTrue(s,"Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات'))","Accueil réel");
      eval(s,"(()=>{Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات')).click();return true})()");
      waitTrue(s,"!!document.querySelector('#ov-backup-export')&&!!document.querySelector('#ov-backup-saf-open')","Écran sauvegarde réel");
      // Fixture only, direct seed refuses any pre-existing herd.
      eval(s,"(()=>{window.__fmSeed='pending';const r=indexedDB.open('DoulaOvinDB');r.onupgradeneeded=()=>{r.transaction.abort();window.__fmSeed='fail';};r.onerror=()=>window.__fmSeed='fail';r.onsuccess=()=>{const c=r.result;try{let tx=c.transaction('animals','readwrite'),a=tx.objectStore('animals'),q=a.count();q.onsuccess=()=>{if(q.result!==0){tx.abort();return;}const dt=new Date().toISOString().slice(0,10);a.add({id:'FM-SAF-FICTIF-1',numero_boucle:'FM-SAF-TEST-1',origine:'achat',race:'Ouled Djellal',sexe:'femelle',poids_initial:42,date_arrivee:dt,date_creation:dt,statut:'stock'});};tx.oncomplete=()=>{c.close();window.__fmSeed='ok';};tx.onabort=()=>{c.close();window.__fmSeed='fail';};}catch(e){c.close();window.__fmSeed='fail';}};return true})()");
      waitTrue(s,"window.__fmSeed==='ok'","Fixture sandbox vide exigée");
      password(s,PW,true);click(s,"ov-backup-export");picker(device);device.pressBack();status(s,"Export annulé","تم إلغاء التصدير");
      password(s,PW,true);click(s,"ov-backup-export");picker(device);save(device);status(s,"enregistré et relu intégralement","تم حفظ النسخة المشفرة والتحقق منها بالكامل");
      click(s,"ov-backup-saf-open");picker(device);device.pressBack();status(s,"Sélection annulée","تم إلغاء الاختيار");
      click(s,"ov-backup-saf-open");picker(device);UiObject2 item=device.wait(Until.findObject(By.text(Pattern.compile("DoulaOvin-FM-Backup-.*\\.encrypted\\.json"))),20000);assertNotNull("Archive locale sauvegardée introuvable dans SAF",item);archiveName=item.getText();assertNotNull(archiveName);item.click();
      waitTrue(s,"!!document.querySelector('#ov-backup-saf-selected')","Archive sélectionnée par SAF");
      password(s,"FAUX-mot-de-passe-123",false);click(s,"ov-backup-preview");status(s,"REFUS","رفض");assertEquals("false",eval(s,"!!document.querySelector('#ov-backup-saf-restore-test')"));
      password(s,PW,false);click(s,"ov-backup-preview");status(s,"authentifiée par mot de passe","تم التحقق بكلمة المرور");waitTrue(s,"Array.from(document.querySelectorAll('#ov-common-backup li')).some(x=>x.textContent.includes('animals:')&&x.textContent.includes('(1)'))","Inventaire un animal fictif");
      click(s,"ov-backup-saf-restore-test");status(s,"restauration profil indépendant validée","تم التحقق من الاستعادة المستقلة");
      eval(s,"(()=>{window.__fmRuntimeToken='avant-fermeture';return true})()");
    }
    assertEquals(PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission(Manifest.permission.INTERNET,c.getPackageName()));
    try(ActivityScenario<MainActivity> restarted=ActivityScenario.launch(MainActivity.class)){
      waitTrue(restarted,"Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات'))","Accueil hors-ligne après fermeture/relance");
      assertEquals("false",eval(restarted,"typeof window.__fmRuntimeToken!=='undefined'"));
      eval(restarted,"(()=>{Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات')).click();return true})()");
      waitTrue(restarted,"!!document.querySelector('#ov-backup-saf-open')","Écran sauvegarde après relance hors-ligne");
      eval(restarted,"(()=>{window.__fmPersist='pending';const r=indexedDB.open('DoulaOvinDB');r.onupgradeneeded=()=>{r.transaction.abort();window.__fmPersist='fail'};r.onerror=()=>window.__fmPersist='fail';r.onsuccess=()=>{const db=r.result;try{const tx=db.transaction('animals','readonly'),st=tx.objectStore('animals'),get=st.get('FM-SAF-FICTIF-1');let ok=false;get.onsuccess=()=>{let a=get.result;ok=!!a&&a.numero_boucle==='FM-SAF-TEST-1'&&a.poids_initial===42&&a.origine==='achat'&&a.sexe==='femelle'&&a.statut==='stock'};tx.oncomplete=()=>{db.close();window.__fmPersist=ok?'ok':'fail'};tx.onabort=()=>{db.close();window.__fmPersist='fail'}}catch(e){db.close();window.__fmPersist='fail'}};return true})()");
      waitTrue(restarted,"window.__fmPersist==='ok'","Fixture persistante, profil source intact après relance");
      click(restarted,"ov-backup-saf-open");picker(device);
      UiObject2 saved=device.wait(Until.findObject(By.text(archiveName)),20000);assertNotNull("Même document local non retrouvé après fermeture",saved);saved.click();
      waitTrue(restarted,"!!document.querySelector('#ov-backup-saf-selected')","Même fichier après nouveau runtime");
      password(restarted,PW,false);click(restarted,"ov-backup-preview");status(restarted,"authentifiée par mot de passe","تم التحقق بكلمة المرور");
      waitTrue(restarted,"Array.from(document.querySelectorAll('#ov-common-backup li')).some(x=>x.textContent.includes('animals:')&&x.textContent.includes('(1)'))","Inventaire sauvegardé persistant après relance hors-ligne");
    }
  }
}
