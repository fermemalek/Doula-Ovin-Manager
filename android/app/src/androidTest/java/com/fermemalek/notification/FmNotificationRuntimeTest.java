package com.fermemalek.notification;
import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.doula.agrimanager.MainActivity;
import org.json.JSONObject;
import java.util.Iterator;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Real application UI, WebView runtime recreation and OS delivery; not an OS reboot. */
@RunWith(AndroidJUnit4.class) public class FmNotificationRuntimeTest {
 private static final String ENABLED="localStorage.getItem('doula-notifications-enabled')==='yes'";
 private static String eval(ActivityScenario<MainActivity>s,String js)throws Exception{AtomicReference<String> r=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);s.onActivity(a->{if(a.getBridge()==null||a.getBridge().getWebView()==null){r.set("null");done.countDown();return;}a.getBridge().getWebView().evaluateJavascript(js,v->{r.set(v);done.countDown();});});assertTrue(done.await(10,TimeUnit.SECONDS));return r.get();}
 private static void waitTrue(ActivityScenario<MainActivity>s,String expr,String label)throws Exception{long end=SystemClock.elapsedRealtime()+40000;while(SystemClock.elapsedRealtime()<end){try{if("true".equals(eval(s,expr)))return;}catch(IllegalStateException e){}SystemClock.sleep(250);}fail(label);}
 private static void click(ActivityScenario<MainActivity>s,String id)throws Exception{waitTrue(s,"!!document.querySelector('#"+id+"')&&!document.querySelector('#"+id+"').disabled","Bouton "+id);assertEquals("true",eval(s,"(()=>{document.querySelector('#"+id+"').click();return true})()"));}
 private static void openReminders(ActivityScenario<MainActivity>s)throws Exception{waitTrue(s,"Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Rappels')||b.textContent.includes('التذكيرات'))","Accueil rappels");eval(s,"(()=>{Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Rappels')||b.textContent.includes('التذكيرات')).click();return true})()");waitTrue(s,"!!document.querySelector('#fm-alarm-toggle')","Commandes notifications réelles");}
 private static JSONObject testRow(Context c)throws Exception{ synchronized(FmAlarmStore.LOCK){JSONObject j=FmAlarmStore.read(c),found=null;Iterator<String> it=j.keys();while(it.hasNext()){JSONObject row=j.getJSONObject(it.next());if(new org.json.JSONArray(row.getString("key")).getString(1).startsWith("test:")){assertNull("Plusieurs tests déjà présents",found);found=row;}}return found;}}
 private static JSONObject awaitRow(Context c)throws Exception{long end=SystemClock.elapsedRealtime()+20000;while(SystemClock.elapsedRealtime()<end){JSONObject row=testRow(c);if(row!=null)return row;SystemClock.sleep(200);}throw new AssertionError("Plan natif non inscrit par UI");}
 private static boolean active(NotificationManager n,int id){for(StatusBarNotification x:n.getActiveNotifications())if(id==x.getId()&&"FM_NOTIFICATION".equals(x.getTag()))return true;return false;}
 private static void cleanup(Context c,JSONObject row)throws Exception{if(row==null)return;synchronized(FmAlarmStore.LOCK){JSONObject j=FmAlarmStore.read(c);String slot=String.valueOf(row.getInt("id"));JSONObject current=j.optJSONObject(slot);if(current!=null){assertEquals(row.getString("key"),current.getString("key"));j.remove(slot);assertTrue(FmAlarmStore.write(c,j));FmAlarmStore.cancel(c,current);}FmAlarmReceiver.dismiss(c,row.getInt("id"));}}
 @Test public void notificationAndCancelAfterWebViewRuntimeRecreated()throws Exception{
  Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();assertEquals("com.doula.ovin.testsim.c8",c.getPackageName());
  if(Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(c.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
  assertTrue(FmAlarmReceiver.allowed(c,null));NotificationManager nm=FmAlarmReceiver.manager(c);assertNotNull(nm);
  synchronized(FmAlarmStore.LOCK){assertEquals("Test exige journal natif initial vide",0,FmAlarmStore.read(c).length());}
  JSONObject a=null,b=null;Boolean wasEnabled=null;
  try{
   try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){
    openReminders(s);wasEnabled="true".equals(eval(s,ENABLED));if(!wasEnabled){click(s,"fm-alarm-toggle");waitTrue(s,ENABLED,"Activation notifications");}
    waitTrue(s,"!!document.querySelector('#fm-alarm-test')","Commande test visible");
    click(s,"fm-alarm-test");a=awaitRow(c);assertTrue("exact".equals(a.optString("actualMode"))||"approximate".equals(a.optString("actualMode")));synchronized(FmAlarmStore.LOCK){assertEquals("Un seul test, aucun rappel tiers",1,FmAlarmStore.read(c).length());}assertFalse(active(nm,a.getInt("id")));eval(s,"(()=>{window.__fmAlarmRuntime='first';return true})()");
   }
   try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){
    openReminders(s);assertEquals("false",eval(s,"typeof window.__fmAlarmRuntime!=='undefined'"));assertEquals("true",eval(s,ENABLED));
    JSONObject old=testRow(c);assertNotNull("Alarme A perdue au reset WebView",old);assertEquals(a.getString("key"),old.getString("key"));assertEquals(a.getInt("id"),old.getInt("id"));
    click(s,"fm-alarm-toggle");waitTrue(s,"!("+ENABLED+")","Désactivation après relance");long end=SystemClock.elapsedRealtime()+20000;while(SystemClock.elapsedRealtime()<end&&testRow(c)!=null)SystemClock.sleep(200);assertNull("A toujours dans journal après désactivation",testRow(c));
    assertFalse(active(nm,a.getInt("id")));click(s,"fm-alarm-toggle");waitTrue(s,ENABLED,"Réactivation après relance");click(s,"fm-alarm-test");b=awaitRow(c);assertTrue("exact".equals(b.optString("actualMode"))||"approximate".equals(b.optString("actualMode")));synchronized(FmAlarmStore.LOCK){assertEquals("Un seul test, aucun rappel tiers",1,FmAlarmStore.read(c).length());}assertNotEquals(a.getInt("id"),b.getInt("id"));
   }
   long end=SystemClock.elapsedRealtime()+150000;boolean received=false;
   while(SystemClock.elapsedRealtime()<end){assertFalse("A annulée a sonné après relance",active(nm,a.getInt("id")));if(active(nm,b.getInt("id"))){received=true;break;}SystemClock.sleep(500);}
   assertTrue("B non reçue par NotificationManager, mode "+b.optString("actualMode"),received);
   long grace=SystemClock.elapsedRealtime()+5000;while(SystemClock.elapsedRealtime()<grace){assertFalse("A annulée a sonné",active(nm,a.getInt("id")));SystemClock.sleep(500);}
   synchronized(FmAlarmStore.LOCK){assertFalse(FmAlarmStore.read(c).has(String.valueOf(b.getInt("id"))));}
  }finally{cleanup(c,a);cleanup(c,b);if(wasEnabled!=null){try(ActivityScenario<MainActivity>s=ActivityScenario.launch(MainActivity.class)){openReminders(s);if(wasEnabled!="true".equals(eval(s,ENABLED))){click(s,"fm-alarm-toggle");waitTrue(s,wasEnabled?ENABLED:"!("+ENABLED+")","Préférence restaurée");}}}}
 }
}
