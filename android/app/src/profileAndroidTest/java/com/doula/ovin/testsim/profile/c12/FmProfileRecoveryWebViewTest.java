package com.doula.ovin.testsim.profile.c12;
import android.Manifest;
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

@RunWith(AndroidJUnit4.class) public class FmProfileRecoveryWebViewTest {
 private static final String PKG="com.doula.ovin.testsim.profile.c12",LOCK="fm-profile-c12.lock";
 private static Context ctx(){return InstrumentationRegistry.getInstrumentation().getTargetContext();}
 private static void sandbox(){Context c=ctx();assertEquals(PKG,c.getPackageName());assertEquals(PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission(Manifest.permission.INTERNET,PKG));assertEquals(0,c.getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_ALLOW_BACKUP);}
 private static String eval(ActivityScenario<MainActivity>s,String js)throws Exception{AtomicReference<String> value=new AtomicReference<>();CountDownLatch ready=new CountDownLatch(1);s.onActivity(a->{if(a.getBridge()==null||a.getBridge().getWebView()==null){value.set("null");ready.countDown();return;}a.getBridge().getWebView().evaluateJavascript(js,v->{value.set(v);ready.countDown();});});assertTrue("WebView JS timeout",ready.await(10,TimeUnit.SECONDS));return value.get();}
 private static void waitTrue(ActivityScenario<MainActivity>s,String expr,String label)throws Exception{long end=SystemClock.elapsedRealtime()+45000;while(SystemClock.elapsedRealtime()<end){try{if("true".equals(eval(s,expr)))return;}catch(IllegalStateException transientNavigation){}SystemClock.sleep(250);}String msg;try{msg=eval(s,"document.body?.innerText?.slice(0,300)||''");}catch(Exception e){msg="Activity indisponible";}fail(label+": "+msg);}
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
 @Test public void realNativeWebViewReadOnlyRecoveryAfterRecreation()throws Exception{sandbox();String name,hash;int epoch;
  try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){
   openApp(s);assertFalse("Lease natif réellement détenu",canAcquire());waitActualMigration(s);
   click(s,"fm-profile-open-maintenance");qualified(s);waitTrue(s,"!!document.querySelector('#fm-profile-maintenance')&&!!window.__fmProfile&&!window.__fmProfileActive","Maintenance exclusive sans App");
   eval(s,"(()=>{window.__fmC12='pending';(async()=>{const m=window.__fmProfile;await m.seedSynthetic();const captured=await m.captureSyntheticV15();const p=await m.prepareLegacy({...captured,approval:'PREPARER ARCHIVE FICTIVE ATTESTEE'});window.__fmC12={name:p.prepared.targetName,hash:p.prepared.targetHash,epoch:p.epoch,active:p.active};})().catch(e=>window.__fmC12={error:String(e)});return true})()");
   waitTrue(s,"window.__fmC12?.active==='DoulaOvinDB'&&!!window.__fmC12.name","Préparation attestation fictive, sans bascule");JSONObject p=new JSONObject(eval(s,"window.__fmC12"));name=p.getString("name");hash=p.getString("hash");epoch=p.getInt("epoch");assertTrue(name.startsWith("DoulaOvinProfile-"));assertTrue(hash.matches("[a-f0-9]{64}"));
   click(s,"fm-profile-maintenance-back");openApp(s);recovery(s,name,hash,epoch);
  }
  long until=SystemClock.elapsedRealtime()+10000;boolean released=false;while(SystemClock.elapsedRealtime()<until){if(canAcquire()){released=true;break;}SystemClock.sleep(200);}assertTrue("Destruction Activity doit libérer lease natif",released);
  try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){openApp(s);assertFalse(canAcquire());recovery(s,name,hash,epoch);click(s,"fm-profile-recovery-back");openApp(s);}
 }
}
