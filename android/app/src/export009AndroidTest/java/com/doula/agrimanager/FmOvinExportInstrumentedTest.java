package com.doula.agrimanager;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.util.Base64;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class) public class FmOvinExportInstrumentedTest {
 private static final String PKG="com.doula.ovin.testsim.export009",PW="FICTIVE-EXPORT-009-2026";
 private static final String STATUS="document.querySelector('[data-testid=ov-export-result]')?.textContent||''";
 private static final Pattern FN=Pattern.compile("DoulaOvin-export-v1-[0-9T-Z\\-]+-[a-f0-9-]{36}\\.encrypted\\.json");
 private static final String[] TABLES={"animals","pesees","lots","ingredients","formulas","feeding_plans","health_records","reminder_overrides","farm_tasks","task_logs","vet_observations","gestations","mises_bas","issues_gestation","adoptions","historique_identification","compteurs_naissances","migration_meta","vet_diseases","vet_products","vet_cases","vet_interventions","death_records","death_rectification_logs","feed_products","feed_stock_batches","feed_stock_movements","animal_stays","boarding_allocations","owner_settlements"};
 private static Context ctx(){return InstrumentationRegistry.getInstrumentation().getTargetContext();}
 private static void sandbox()throws Exception{
  assertEquals(PKG,ctx().getPackageName());
  assertEquals(PackageManager.PERMISSION_DENIED,ctx().getPackageManager().checkPermission(Manifest.permission.INTERNET,PKG));
  String[] perms=ctx().getPackageManager().getPackageInfo(PKG,PackageManager.GET_PERMISSIONS).requestedPermissions;
  if(perms!=null)for(String p:perms)assertFalse("permission stockage inattendue "+p,p.equals("android.permission.MANAGE_EXTERNAL_STORAGE")||p.equals("android.permission.READ_EXTERNAL_STORAGE")||p.equals("android.permission.WRITE_EXTERNAL_STORAGE")||p.startsWith("android.permission.READ_MEDIA_"));
 }
 private static String eval(String js)throws Exception{
  AtomicReference<String> value=new AtomicReference<>();AtomicReference<Throwable> err=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
  assertTrue(new Handler(Looper.getMainLooper()).post(()->{try{MainActivity a=null;for(Activity v:ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED))if(v instanceof MainActivity){if(a!=null)throw new IllegalStateException("multiple activities");a=(MainActivity)v;}if(a==null||a.getBridge()==null){value.set("null");done.countDown();return;}a.getBridge().getWebView().evaluateJavascript(js,x->{value.set(x);done.countDown();});}catch(Throwable e){err.set(e);done.countDown();}}));
  assertTrue("WebView timeout",done.await(10,TimeUnit.SECONDS));if(err.get()!=null)throw new AssertionError(err.get());return value.get();
 }
 private static String text(String expr)throws Exception{return new JSONArray("["+eval(expr)+"]").getString(0);}
 private static void waitTrue(String expr,String label)throws Exception{long end=SystemClock.elapsedRealtime()+60000;while(SystemClock.elapsedRealtime()<end){if("true".equals(eval(expr)))return;SystemClock.sleep(250);}fail(label+" (no expected UI)");}
 private static JSONObject js(String body)throws Exception{
  assertEquals("true",eval("(()=>{window.__fm009={pending:true};(async()=>{"+body+"})().then(v=>window.__fm009={ok:true,value:v},e=>window.__fm009={ok:false,error:String(e)});return true})()"));
  waitTrue("typeof window.__fm009?.ok==='boolean'","async operation");JSONObject r=new JSONObject(eval("window.__fm009"));assertTrue(r.toString(),r.getBoolean("ok"));return r.getJSONObject("value");
 }
 private static void homepage()throws Exception{waitTrue("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات'))","home");}
 private static void stats()throws Exception{
  homepage();assertEquals("true",eval("(()=>{Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Statistiques')||b.textContent.includes('الإحصائيات')).click();return true})()"));
  waitTrue("!!document.querySelector('[data-testid=ov-export-button]')&&!document.querySelector('[data-testid=ov-export-button]').disabled","export panel");
  assertEquals("false",eval("!!document.querySelector('input[type=file]')"));
 }
 private static void password(String first,String second)throws Exception{assertEquals("true",eval("(()=>{document.querySelector('[data-testid=ov-export-password]').value="+JSONObject.quote(first)+";document.querySelector('[data-testid=ov-export-confirm]').value="+JSONObject.quote(second)+";return true})()"));}
 private static void click(boolean twice)throws Exception{waitTrue("!!document.querySelector('[data-testid=ov-export-button]')&&!document.querySelector('[data-testid=ov-export-button]').disabled","export ready");assertEquals("true",eval("(()=>{const b=document.querySelector('[data-testid=ov-export-button]');b.click();"+(twice?"b.click();":"")+"return true})()"));}
 private static boolean pickerVisible(UiDevice d,long ms){return d.wait(Until.hasObject(By.pkg(Pattern.compile("com\\.(google\\.android|android)\\.documentsui"))),ms);}
 private static void picker(UiDevice d){assertTrue("real Android DocumentsUI missing",pickerVisible(d,20000));}
 private static void save(UiDevice d){
  UiObject2 b=d.wait(Until.findObject(By.text(Pattern.compile("(?i)^save$|^enregistrer$|^حفظ$"))),15000);
  if(b==null)b=d.findObject(By.res(Pattern.compile(".*:id/action_menu_save")));
  assertNotNull("Save DocumentsUI missing",b);b.click();
 }
 private static void cancelled()throws Exception{waitTrue("("+STATUS+").includes('Export annulé')||("+STATUS+").includes('تم إلغاء التصدير')","cancelled status");}
 private static String saved()throws Exception{waitTrue("("+STATUS+").includes('enregistré et relu')||("+STATUS+").includes('إعادة قراءته')","confirmed readback");return text(STATUS);}
 private static String hex(byte[] b)throws Exception{StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,"%02x",x&255));return s.toString();}
 private static String sha(byte[] b)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(b));}
 private static byte[] shell(String command,int max)throws Exception{
  ParcelFileDescriptor fd=InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
  try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd);ByteArrayOutputStream out=new ByteArrayOutputStream()){
   byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()>max-n)throw new IOException("test file too large");out.write(b,0,n);}return out.toByteArray();
  }
 }
 private static String filename(String report){Matcher m=FN.matcher(report);assertTrue("confirmed filename missing",m.find());return m.group();}
 private static String localPath(String name)throws Exception{
  assertTrue(FN.matcher(name).matches());
  // UiAutomationConnection invokes Runtime.exec(String): do not use shell quotes, pipes or redirection.
  // Exact UUID filename only, fresh synthetic emulator (sandbox() asserted by each test).
  String found=new String(shell("find /storage/emulated/0 -maxdepth 4 -type f -name "+name,8192),StandardCharsets.UTF_8).trim();
  if(found.isEmpty())found=new String(shell("find /sdcard/Download /sdcard/Documents -maxdepth 3 -type f -name "+name,8192),StandardCharsets.UTF_8).trim();
  assertTrue("file not independently found: "+name+"; matches="+(found.isEmpty()?0:found.split("\\R").length), (found.startsWith("/storage/emulated/0/")||found.startsWith("/sdcard/"))&&found.endsWith("/"+name)&&!found.contains("\n")&&!found.contains("\r")&&found.matches("[A-Za-z0-9/_.-]+")&&!found.contains("/../"));
  return found;
 }
 private static byte[] readFile(String name)throws Exception{return shell("cat "+localPath(name),FmOvinExportPlugin.MAX_WIRE+1);}
 private static JSONObject decrypt(byte[] wire,String password)throws Exception{
  JSONObject h=new JSONObject(new String(wire,StandardCharsets.UTF_8));assertEquals("FM_BACKUP_ENCRYPTED_V1",h.getString("format"));assertEquals(FmOvinExportPlugin.SCHEMA,h.getString("schemaVersion"));assertEquals("OV",h.getString("appId"));
  String salt=h.getString("salt"),nonce=h.getString("nonce");assertTrue(salt.matches("[A-Za-z0-9+/=]+")&&nonce.matches("[A-Za-z0-9+/=]+"));
  String aad="[\"FM_BACKUP_ENCRYPTED_V1\",1,\"AES-GCM-256\",\"PBKDF2-HMAC-SHA256\",600000,\"OV\",\""+FmOvinExportPlugin.SCHEMA+"\",\""+salt+"\",\""+nonce+"\"]";
  PBEKeySpec spec=new PBEKeySpec(password.toCharArray(),Base64.decode(salt,Base64.NO_WRAP),600000,256);byte[] key=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();spec.clearPassword();byte[] plain=null;
  try{Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,Base64.decode(nonce,Base64.NO_WRAP)));c.updateAAD(aad.getBytes(StandardCharsets.UTF_8));plain=c.doFinal(Base64.decode(h.getString("ciphertext"),Base64.NO_WRAP));return new JSONObject(new String(plain,StandardCharsets.UTF_8));}
  finally{Arrays.fill(key,(byte)0);if(plain!=null)Arrays.fill(plain,(byte)0);}
 }
 private static String snapshot()throws Exception{
  String names=new JSONArray(Arrays.asList(TABLES)).toString();
  return js("const names="+names+";const s=await new Promise((res,rej)=>{const q=indexedDB.open('DoulaOvinDB');q.onerror=()=>rej(q.error);q.onupgradeneeded=()=>{q.transaction.abort();rej(Error('missing'))};q.onsuccess=()=>{const d=q.result,t=d.transaction(names,'readonly'),x={};for(const n of names){const r=t.objectStore(n).getAll();r.onsuccess=()=>x[n]=r.result}t.oncomplete=()=>{d.close();res(x)};t.onabort=()=>{d.close();rej(t.error)}}});const text=JSON.stringify(s,(_,v)=>v===undefined?{__fixture_undefined__:true}:v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);return {hash:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('')}").getString("hash");
 }
 private static void waitMigration()throws Exception{
  long end=SystemClock.elapsedRealtime()+60000;while(SystemClock.elapsedRealtime()<end){JSONObject r=js("const v=await new Promise((res,rej)=>{const q=indexedDB.open('DoulaOvinDB');q.onerror=()=>rej(q.error);q.onupgradeneeded=()=>{q.transaction.abort();rej(Error('missing'))};q.onsuccess=()=>{const d=q.result,t=d.transaction('migration_meta','readonly'),a=t.objectStore('migration_meta').get('v12-reproduction-genealogy-gestation-147');a.onsuccess=()=>{d.close();res(!!a.result)};a.onerror=()=>rej(a.error)}});return {ok:v}");if(r.getBoolean("ok"))return;SystemClock.sleep(250);}fail("migration marker absent");
 }
 private static void seed()throws Exception{
  JSONObject r=js("const seeded=await new Promise((res,rej)=>{const q=indexedDB.open('DoulaOvinDB');q.onerror=()=>rej(q.error);q.onsuccess=()=>{const d=q.result,t=d.transaction(['animals','feed_products','feed_stock_batches'],'readwrite'),a=t.objectStore('animals').count(),f=t.objectStore('feed_products').count();f.onsuccess=()=>{if(a.result!==0||f.result!==0){t.abort();return;}t.objectStore('feed_products').add({id:'F-EXPORT',nom:'FICTIF',categorie:'fourrage',unite_base:'kg',composition_connue:'inconnue',nom_ar:undefined,archive:false,date_creation:'2026-01-01',date_modification:'2026-01-01'});t.objectStore('feed_stock_batches').add({id:'F-BATCH',product_id:'F-EXPORT',type_entree:'achat',date_entree:'2026-01-01',quantite_initiale:100,quantite_restante:100,unite:'kg',prix_unitaire_dzd:0,justificatif:'data:image/png;base64,AA==',statut:'actif',date_creation:'2026-01-01'});};t.oncomplete=()=>{d.close();res(true)};t.onabort=()=>{d.close();rej(Error('fresh fixture required'))}}});return {seeded}");assertTrue(r.getBoolean("seeded"));
 }
 private static void monitor()throws Exception{
  assertEquals("true",eval("(()=>{window.__fmWrites=[];const orig=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){if(this.name==='DoulaOvinDB')window.__fmWrites.push(['tx',args[1]??'readonly']);return orig.apply(this,args)};for(const name of ['add','put','delete','clear']){const f=IDBObjectStore.prototype[name];IDBObjectStore.prototype[name]=function(...args){if(this.transaction.db.name==='DoulaOvinDB')window.__fmWrites.push(['write',name]);return f.apply(this,args)}}return true})()"));
 }
 private static void verifyArchive(byte[] wire,String report)throws Exception{
  assertTrue(report.contains(sha(wire)));assertFalse(new String(wire,StandardCharsets.UTF_8).contains("F-EXPORT"));
  JSONObject container=decrypt(wire,PW),manifest=container.getJSONObject("manifest");String payload=container.getString("payloadJson");assertEquals("FM_BACKUP_V1",container.getString("format"));assertEquals(sha(payload.getBytes(StandardCharsets.UTF_8)),manifest.getString("sha256"));assertTrue(report.contains(manifest.getString("sha256")));assertEquals(payload.getBytes(StandardCharsets.UTF_8).length,manifest.getInt("byteLength"));
  JSONObject p=new JSONObject(payload);assertEquals("OV",p.getString("appId"));assertEquals(FmOvinExportPlugin.SCHEMA,p.getString("schemaVersion"));JSONObject s=p.getJSONObject("sections");assertEquals(34,s.length());
  JSONObject counts=manifest.getJSONObject("counts");for(String table:TABLES)assertEquals(s.getJSONArray(table).length(),counts.getInt(table));
  assertEquals(0,s.getJSONArray("animals").length());JSONObject feed=s.getJSONArray("feed_products").getJSONObject(0);assertEquals("F-EXPORT",feed.getString("id"));assertFalse(feed.getBoolean("archive"));assertFalse(feed.has("nom_ar"));
  JSONArray counters=s.getJSONArray("native_key_generators");assertEquals(14,counters.length());for(int i=0;i<counters.length();i++)assertTrue(counters.getJSONObject(i).isNull("nextKey"));assertFalse(s.getJSONArray("export_metadata").getJSONObject(0).getBoolean("restorationQualified"));
  boolean undef=false,media=false;JSONArray u=s.getJSONArray("undefined_fields"),m=s.getJSONArray("media_inventory");for(int i=0;i<u.length();i++){JSONObject x=u.getJSONObject(i);if("F-EXPORT".equals(x.getString("rowKey"))&&"nom_ar".equals(x.getJSONArray("path").getString(0)))undef=true;}for(int i=0;i<m.length();i++){JSONObject x=m.getJSONObject(i);if("F-BATCH".equals(x.getString("rowKey"))&&"6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d".equals(x.optString("sha256")))media=true;}assertTrue(undef);assertTrue(media);
  boolean wrong=false;try{decrypt(wire,"FICTIVE-WRONG-1234");}catch(Exception e){wrong=true;}assertTrue("wrong password accepted",wrong);
 }
 @Test(timeout=300000L) public void realUiSafExportsTwiceZeroAnimalsNoWrites()throws Exception{
  sandbox();UiDevice d=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());String before;
  try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
   homepage();waitMigration();seed();stats();before=snapshot();monitor();
   password(PW,"FICTIVE-DIFFERENT-123");click(false);waitTrue("("+STATUS+").includes('Export refusé')||("+STATUS+").includes('تم رفض التصدير')","mismatch refused");assertFalse(pickerVisible(d,1000));
   password(PW,PW);click(true);picker(d);d.pressBack();cancelled();
   JSONObject invalid=js("const p=window.Capacitor.Plugins.FmOvinExport,filename='DoulaOvin-export-v1-2026-12-27T01-02-03-004Z-00000000-0000-4000-8000-000000000009.encrypted.json';let clear=false,large=false;try{await p.createEncrypted({filename,text:'{\\\"animals\\\":[]}',sha256:'0'.repeat(64)})}catch{clear=true}try{await p.createEncrypted({filename,text:'X'.repeat(4*1024*1024+1),sha256:'0'.repeat(64)})}catch{large=true}return {clear,large}");assertTrue(invalid.getBoolean("clear")&&invalid.getBoolean("large"));assertFalse(pickerVisible(d,1000));
   password(PW,PW);click(false);picker(d);save(d);String report1=saved(),name1=filename(report1);byte[] a=readFile(name1);verifyArchive(a,report1);
   password(PW,PW);click(false);picker(d);save(d);String report2=saved(),name2=filename(report2);byte[] b=readFile(name2);verifyArchive(b,report2);assertNotEquals(name1,name2);assertNotEquals(sha(a),sha(b));assertArrayEquals(a,readFile(name1));
   assertEquals("true",eval("window.__fmWrites.some(x=>x[0]==='tx'&&x[1]==='readonly')&&!window.__fmWrites.some(x=>x[0]==='write'||x[1]!=='readonly')"));assertEquals(before,snapshot());Arrays.fill(a,(byte)0);Arrays.fill(b,(byte)0);
  }
  try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){homepage();waitMigration();stats();assertEquals(before,snapshot());assertEquals("true",eval("("+STATUS+")===''"));}
 }
 @Test(timeout=180000L) public void activityDestructionWhilePickerOpenRequiresNewExport()throws Exception{
  sandbox();UiDevice d=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class);
  try{homepage();waitMigration();stats();password(PW,PW);click(false);picker(d);}finally{s.close();}
  if(pickerVisible(d,1000))d.pressBack();
  try(ActivityScenario<MainActivity>fresh=ActivityScenario.launch(MainActivity.class)){
   homepage();waitMigration();stats();assertEquals("true",eval("("+STATUS+")===''"));String before=snapshot();monitor();password(PW,PW);click(false);picker(d);save(d);String report=saved();byte[] wire=readFile(filename(report));assertTrue(report.contains(sha(wire)));JSONObject plain=decrypt(wire,PW);JSONObject sections=new JSONObject(plain.getString("payloadJson")).getJSONObject("sections");assertEquals(34,sections.length());assertEquals(14,sections.getJSONArray("native_key_generators").length());assertEquals(before,snapshot());assertEquals("true",eval("!window.__fmWrites.some(x=>x[0]==='write'||x[1]!=='readonly')"));Arrays.fill(wire,(byte)0);
  }
 }
 private interface Throwing {void run()throws Exception;}
 private static void reject(Throwing f)throws Exception{boolean denied=false;try{f.run();}catch(Exception e){denied=true;}assertTrue("expected refusal",denied);}
 private static String validHeader(){return "{\"format\":\"FM_BACKUP_ENCRYPTED_V1\",\"version\":1,\"algorithm\":\"AES-GCM-256\",\"kdf\":\"PBKDF2-HMAC-SHA256\",\"iterations\":600000,\"appId\":\"OV\",\"schemaVersion\":\""+FmOvinExportPlugin.SCHEMA+"\",\"salt\":\"AAAAAAAAAAAAAAAAAAAAAA==\",\"nonce\":\"AAAAAAAAAAAAAAAA\",\"ciphertext\":\"AAAAAAAAAAAAAAAAAAAAAAA=\"}";}
 @Test public void headerAndStreamFaultsFailClosed()throws Exception{
  sandbox();String h=validHeader();FmOvinExportPlugin.encryptedOnly(h);reject(()->FmOvinExportPlugin.encryptedOnly("{\"animals\":[]}"));reject(()->FmOvinExportPlugin.encryptedOnly(h.replace("\"version\":1","\"version\":\"1\"")));reject(()->FmOvinExportPlugin.encryptedOnly(h.replace(FmOvinExportPlugin.SCHEMA,"legacy")));reject(()->FmOvinExportPlugin.encryptedOnly(h.replace("{","{\"format\":\"FM_BACKUP_ENCRYPTED_V1\",")));reject(()->FmOvinExportPlugin.encryptedOnly(h+" trailing"));
  byte[] a=new byte[20000];Arrays.fill(a,(byte)7);ByteArrayOutputStream out=new ByteArrayOutputStream();FmOvinExportPlugin.writeStream(out,a,()->true);assertArrayEquals(a,out.toByteArray());FmOvinExportPlugin.FileCheck f=FmOvinExportPlugin.digestStream(new ByteArrayInputStream(a),()->true);assertTrue(FmOvinExportPlugin.matches(f,a.length,sha(a)));assertFalse(FmOvinExportPlugin.matches(f,a.length-1,sha(a)));assertFalse(FmOvinExportPlugin.matches(f,a.length,sha(new byte[0])));
  reject(()->FmOvinExportPlugin.writeStream(new ByteArrayOutputStream(),new byte[FmOvinExportPlugin.MAX_WIRE+1],()->true));reject(()->FmOvinExportPlugin.writeStream(new ByteArrayOutputStream(),a,()->false));reject(()->FmOvinExportPlugin.digestStream(new ByteArrayInputStream(a),()->false));reject(()->FmOvinExportPlugin.digestStream(new ByteArrayInputStream(new byte[FmOvinExportPlugin.MAX_WIRE+1]),()->true));
  reject(()->FmOvinExportPlugin.writeStream(new OutputStream(){public void write(int v)throws IOException{throw new IOException("fixture write denied");}},a,()->true));reject(()->FmOvinExportPlugin.digestStream(new InputStream(){public int read()throws IOException{throw new IOException("fixture read denied");}},()->true));
 }
}
