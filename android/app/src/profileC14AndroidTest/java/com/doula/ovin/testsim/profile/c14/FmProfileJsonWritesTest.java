package com.doula.ovin.testsim.profile.c14;
import android.Manifest;
import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import java.util.concurrent.atomic.AtomicBoolean;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.doula.agrimanager.MainActivity;
import java.io.File;
import java.io.RandomAccessFile;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class) public class FmProfileJsonWritesTest {
 private static final String PKG="com.doula.ovin.testsim.profile.c14",LOCK="fm-profile-c14.lock";
 private static Context ctx(){return InstrumentationRegistry.getInstrumentation().getTargetContext();}
 private static void sandbox(){Context c=ctx();assertEquals(PKG,c.getPackageName());assertEquals(PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission(Manifest.permission.INTERNET,PKG));assertEquals(0,c.getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_ALLOW_BACKUP);}
 private static void phase(String v){Log.i("FmOvC14","PHASE "+v+" @"+SystemClock.elapsedRealtime());}
 private static String eval(ActivityScenario<MainActivity>s,String js)throws Exception{
  AtomicReference<String> value=new AtomicReference<>();AtomicReference<Throwable> error=new AtomicReference<>();CountDownLatch ready=new CountDownLatch(1);AtomicBoolean expired=new AtomicBoolean(false);
  assertTrue(new Handler(Looper.getMainLooper()).post(()->{if(expired.get()){ready.countDown();return;}try{MainActivity target=null;for(Activity a:ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)){if(a instanceof MainActivity){if(target!=null)throw new IllegalStateException("Multiple resumed activities");target=(MainActivity)a;}}if(target==null||target.getBridge()==null||target.getBridge().getWebView()==null){value.set("null");ready.countDown();return;}if(!expired.get())target.getBridge().getWebView().evaluateJavascript(js,v->{value.set(v);ready.countDown();});else ready.countDown();}catch(Throwable t){error.set(t);ready.countDown();}}));
  try{assertTrue("WebView main/JS timeout",ready.await(8,TimeUnit.SECONDS));}finally{expired.set(true);}if(error.get()!=null)throw new AssertionError("WebView error",error.get());return value.get();
 }
 private static void waitTrue(ActivityScenario<MainActivity>s,String expr,String label)throws Exception{long end=SystemClock.elapsedRealtime()+90000;while(SystemClock.elapsedRealtime()<end){try{if("true".equals(eval(s,expr)))return;}catch(IllegalStateException transientNavigation){}SystemClock.sleep(250);}String msg;try{msg=eval(s,"document.body?.innerText?.slice(0,300)||''");}catch(Exception e){msg="Activity indisponible";}fail(label+": "+msg);}
 private static void click(ActivityScenario<MainActivity>s,String id)throws Exception{waitTrue(s,"!!document.querySelector('#"+id+"')&&!document.querySelector('#"+id+"').disabled","Bouton "+id);assertEquals("true",eval(s,"(()=>{document.querySelector('#"+id+"').click();return true})()"));}
 private static void qualified(ActivityScenario<MainActivity>s)throws Exception{waitTrue(s,"window.__fmProfileRuntime?.status==='qualified-test'&&window.__fmProfileRuntime.packageId==='"+PKG+"'&&window.__fmProfileRuntime.processName==='"+PKG+"'&&window.__fmProfileRuntime.internetDenied===true&&window.__fmProfileRuntime.singleActivityLease===true&&isSecureContext&&!!crypto.subtle&&typeof indexedDB.databases==='function'&&!!navigator.locks","Qualification native et Web Locks");}
 private static boolean canAcquire()throws Exception{File f=new File(ctx().getNoBackupFilesDir(),LOCK);try(RandomAccessFile file=new RandomAccessFile(f,"rw")){try{FileLock l=file.getChannel().tryLock();if(l==null)return false;l.release();return true;}catch(OverlappingFileLockException held){return false;}}}
 private static void openApp(ActivityScenario<MainActivity>s)throws Exception{qualified(s);waitTrue(s,"window.__fmProfileActive==='DoulaOvinDB'&&!!document.querySelector('#fm-profile-open-recovery')","App réelle profil source");assertEquals("false",eval(s,"!!window.__fmProfile"));assertEquals("true",eval(s,"localStorage.getItem('doula-notifications-enabled')==='no'"));}
 private static void waitActualMigration(ActivityScenario<MainActivity>s)throws Exception{
 String probe="(()=>{window.__fmMarker='pending';const r=indexedDB.open('DoulaOvinDB');r.onupgradeneeded=()=>{r.transaction.abort();window.__fmMarker='fail'};r.onerror=()=>window.__fmMarker='fail';r.onsuccess=()=>{const c=r.result;try{const tx=c.transaction('migration_meta','readonly'),q=tx.objectStore('migration_meta').get('v12-reproduction-genealogy-gestation-147');let ok=false;q.onsuccess=()=>ok=!!q.result;tx.oncomplete=()=>{c.close();window.__fmMarker=ok?'ok':'missing'};tx.onabort=()=>{c.close();window.__fmMarker='fail'}}catch(e){c.close();window.__fmMarker='fail'}};return true})()";
 long end=SystemClock.elapsedRealtime()+45000;
 while(SystemClock.elapsedRealtime()<end){eval(s,probe);long one=SystemClock.elapsedRealtime()+3000;while(SystemClock.elapsedRealtime()<one){if("true".equals(eval(s,"window.__fmMarker==='ok'")))return;if("true".equals(eval(s,"window.__fmMarker==='fail'")))fail("Lecture marqueur migration impossible");if("true".equals(eval(s,"window.__fmMarker==='missing'")))break;SystemClock.sleep(100);}SystemClock.sleep(250);}
 fail("Marqueur V12 produit par App réel absent");
 }
 private static void recovery(ActivityScenario<MainActivity>s,String name,String hash,int epoch)throws Exception{click(s,"fm-profile-open-recovery");qualified(s);String q=JSONObject.quote(name),h=JSONObject.quote(hash);waitTrue(s,"!!document.querySelector('#fm-profile-recovery')&&window.__fmProfileRecovery?.active==='DoulaOvinDB'&&window.__fmProfileRecovery.epoch==="+epoch+"&&window.__fmProfileRecovery.activeHash==="+h+"&&window.__fmProfileRecovery.animals===5&&window.__fmProfileRecovery.readOnly===true&&window.__fmProfileRecovery.prepared?.name==="+q+"&&window.__fmProfileRecovery.prepared.hash==="+h+"&&window.__fmProfileRecovery.prepared.hashVerified===true&&window.__fmProfileRecovery.prepared.strictEqual===true&&window.__fmProfileRecovery.prepared.counters===14","Récupération indépendante exacte en lecture seule");assertEquals("false",eval(s,"!!window.__fmProfile||!!window.__fmProfileActive||!!document.querySelector('#fm-profile-open-maintenance')"));assertFalse("Verrou natif perdu lors navigation",canAcquire());}
 @Test public void nativeBusyLeaseBlocksBeforeAnyAppMount()throws Exception{sandbox();File f=new File(ctx().getNoBackupFilesDir(),LOCK);try(RandomAccessFile owner=new RandomAccessFile(f,"rw");FileLock held=owner.getChannel().tryLock()){assertNotNull("Avant lancement le test doit pouvoir tenir verrou",held);try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){waitTrue(s,"!!document.querySelector('#fm-profile-blocked')","Verrou natif occupé refuse bootstrap");assertEquals("false",eval(s,"!!window.__fmProfileRuntime||!!window.__fmProfileActive||!!window.__fmProfile||!!document.querySelector('#fm-profile-open-recovery')"));}}}
 private static final String BASE="DoulaOvinDB";
 private static JSONObject js(ActivityScenario<MainActivity>s,String body)throws Exception{
  assertEquals("true",eval(s,"(()=>{window.__fm13={pending:true};(async()=>{"+body+"})().then(v=>window.__fm13={ok:true,value:v},e=>window.__fm13={ok:false,error:String(e)});return true})()"));
  waitTrue(s,"typeof window.__fm13?.ok==='boolean'","C14 opération terminée");
  JSONObject r=new JSONObject(eval(s,"window.__fm13"));assertTrue(r.toString(),r.getBoolean("ok"));return r.getJSONObject("value");
 }
 private static void app(ActivityScenario<MainActivity>s,String n)throws Exception{
  qualified(s);waitTrue(s,"window.__fmProfileActive==="+JSONObject.quote(n)+"&&!!document.querySelector('#fm-profile-open-maintenance')","App réel "+n);assertFalse(canAcquire());assertEquals("false",eval(s,"!!window.__fmProfile"));assertEquals("true",eval(s,"localStorage.getItem('doula-notifications-enabled')==='no'"));
  JSONObject l=js(s,"const q=await navigator.locks.query();return {shared:q.held.some(x=>x.name==='fm-ov-profile-test-switch-v1'&&x.mode==='shared')}");assertTrue(l.getBoolean("shared"));
 }
 private static void maintenance(ActivityScenario<MainActivity>s)throws Exception{
  click(s,"fm-profile-open-maintenance");qualified(s);waitTrue(s,"!!window.__fmProfile&&!!document.querySelector('#fm-profile-maintenance')&&!window.__fmProfileActive","Maintenance réelle");assertFalse(canAcquire());JSONObject l=js(s,"const q=await navigator.locks.query();return {exclusive:q.held.some(x=>x.name==='fm-ov-profile-test-switch-v1'&&x.mode==='exclusive')}");assertTrue(l.getBoolean("exclusive"));
 }
 private static void released()throws Exception{long t=SystemClock.elapsedRealtime()+10000;while(SystemClock.elapsedRealtime()<t){if(canAcquire())return;SystemClock.sleep(150);}fail("Lease native non libérée");}
 private static void input(ActivityScenario<MainActivity>s,String selector,String value)throws Exception{
  String q=JSONObject.quote(selector);waitTrue(s,"!!document.querySelector("+q+")","input "+selector);
  assertEquals("true",eval(s,"(()=>{const e=document.querySelector("+q+");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,"+JSONObject.quote(value)+");e.dispatchEvent(new Event('input',{bubbles:true}));return true})()"));
 }
 @Test(timeout=300000L) public void realNativeStrictWritesAndColdIndependentRestoration()throws Exception{
  sandbox();JSONObject receipt;
  phase("fresh app real purchase form");
  try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){
   app(s,BASE);waitActualMigration(s);click(s,"fm-c13-purchase");input(s,"input[placeholder='26']","26");input(s,"input[placeholder='17']","17");waitTrue(s,"document.querySelector(\"input[placeholder='00001']\")?.value!=='00000'","chrono proposé");input(s,"input[placeholder='00001']","99114");input(s,"input[list='races-list']","FICTIF C14");input(s,"input[placeholder='0.0']","51");
   assertEquals("true",eval(s,"(()=>{document.querySelector(\"input[name='sexeAchat'][value='male']\").click();window.__fmAlert='';window.alert=x=>window.__fmAlert=String(x);return true})()"));assertEquals("true",eval(s,"(()=>{document.querySelector(\"form button[type='submit']\").click();return true})()"));waitTrue(s,"window.__fmAlert?.includes('99114')","Vrai formulaire achat confirmé");
   maintenance(s);JSONObject p=js(s,"const m=window.__fmProfile,a=await m.inspectNamedProfile('DoulaOvinDB'),v=a.animals.find(x=>x.id.endsWith('-99114'));return {hash:a.hash,count:a.animals.length,added:!!v&&v.poids_initial===51&&v.race==='FICTIF C14'&&!Object.prototype.hasOwnProperty.call(v,'photo')&&!Object.prototype.hasOwnProperty.call(v,'date_naissance'),counters:a.counters.length}");assertEquals(1,p.getInt("count"));assertEquals(14,p.getInt("counters"));assertTrue(p.getBoolean("added"));
   JSONObject denied=js(s,"let denied=false;try{await window.__fmProfile.runC14WriteQualification('REFUS')}catch{denied=true}return {denied}");assertTrue(denied.getBoolean("denied"));
   phase("qualified 62 controls in two independent fixtures");
   receipt=js(s,"return await window.__fmProfile.runC14WriteQualification('QUALIFIER ECRITURES FICTIVES C14')");assertEquals(receipt.toString(),62,receipt.getJSONArray("tests").length());assertEquals(30,receipt.getInt("tableCount"));assertEquals(14,receipt.getInt("counters"));assertEquals(5,receipt.getInt("animals"));assertEquals(p.getString("hash"),receipt.getString("sourceHash"));assertEquals(1,receipt.getInt("sourceAnimals"));assertTrue(receipt.getString("hash").matches("[a-f0-9]{64}"));assertFalse(canAcquire());phase("62 controls PASS, source preserved");
   click(s,"fm-profile-maintenance-back");app(s,BASE);
  }
  released();phase("cold activity reopen both fixtures and independent preview");
  try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){
   app(s,BASE);maintenance(s);JSONObject after=js(s,"return await window.__fmProfile.recheckC14WriteQualification("+receipt.toString()+")");assertEquals(receipt.getString("hash"),after.getString("hash"));assertEquals(receipt.getString("sourceHash"),after.getString("sourceHash"));assertEquals(1,after.getInt("sourceAnimals"));assertEquals(30,after.getInt("tableCount"));assertEquals(14,after.getInt("counters"));assertEquals(5,after.getInt("animals"));assertTrue(after.getBoolean("dirtyPreserved"));assertTrue(after.getBoolean("cleanVerified"));assertTrue(after.getBoolean("previewVerified"));click(s,"fm-profile-maintenance-back");app(s,BASE);phase("cold independent restore/hash and dirty quarantine verified");
  }
  released();
 }
}
