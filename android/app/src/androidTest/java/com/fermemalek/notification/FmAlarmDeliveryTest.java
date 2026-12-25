package com.fermemalek.notification;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.UUID;
import static org.junit.Assert.*;

/** Real OS delivery/cancellation plus explicit simulated boot-handler case; no device reboot. */
@RunWith(AndroidJUnit4.class)
public class FmAlarmDeliveryTest {
    private static JSONObject create(Context c,String suffix,long deadline, boolean exact)throws Exception {
        String key=FmAlarmPolicy.canonicalKey("OV","test:"+UUID.randomUUID()+suffix,"due");
        JSONObject in=new JSONObject().put("appId","OV").put("key",key).put("id",FmAlarmPolicy.nativeId(key))
            .put("revision",0).put("triggerAtMs",deadline).put("mode",exact?"exact":"approximate")
            .put("approved",true).put("status","scheduled").put("title","Test OV "+suffix)
            .put("silent",false).put("urgent",false).put("requestedUrgent",false);
        return FmAlarmStore.validate(c,in,true);
    }
    private static void install(Context c,JSONObject row)throws Exception {
        synchronized(FmAlarmStore.LOCK){
            JSONObject journal=FmAlarmStore.read(c);
            FmAlarmStore.validateStored(c,journal);
            assertFalse(FmAlarmStore.hasCollision(journal,row));
            String id=String.valueOf(row.getInt("id")); assertFalse(journal.has(id));
            String mode=FmAlarmStore.schedule(c,row);
            assertTrue("Unexpected mode: "+mode,"exact".equals(mode)||"approximate".equals(mode));
            row.put("actualMode",mode); journal.put(id,row); assertTrue(FmAlarmStore.write(c,journal));
        }
    }
    private static void cancel(Context c,JSONObject row)throws Exception {
        synchronized(FmAlarmStore.LOCK){
            JSONObject journal=FmAlarmStore.read(c); String id=String.valueOf(row.getInt("id"));
            JSONObject current=journal.optJSONObject(id);
            if(current!=null){assertEquals(row.getString("key"),current.getString("key")); journal.remove(id); assertTrue(FmAlarmStore.write(c,journal)); FmAlarmStore.cancel(c,current);}
            FmAlarmReceiver.dismiss(c,row.getInt("id"));
        }
    }
    private static boolean active(NotificationManager manager,int id){
        for(StatusBarNotification n:manager.getActiveNotifications())if(n.getId()==id&&"FM_NOTIFICATION".equals(n.getTag()))return true;
        return false;
    }
    @Test public void realAlarmReceivesOnlyNonCancelledNotification()throws Exception{
        Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.doula.ovin.testsim.c8",c.getPackageName());
        if(Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation()
            .grantRuntimePermission(c.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
        assertTrue("Test requires notification permission",FmAlarmReceiver.allowed(c,null));
        NotificationManager nm=FmAlarmReceiver.manager(c); assertNotNull(nm);
        AlarmManager am=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE); assertNotNull(am);
        boolean exact=FmAlarmStore.exactAllowed(am);
        long deadline=System.currentTimeMillis()+25000;
        JSONObject a=create(c,"delivery",deadline,exact), b=create(c,"cancelled",deadline,exact);
        int idA=a.getInt("id"),idB=b.getInt("id"); assertNotEquals(idA,idB);
        try{
            install(c,a);install(c,b);cancel(c,b);
            synchronized(FmAlarmStore.LOCK){JSONObject journal=FmAlarmStore.read(c);assertTrue(journal.has(String.valueOf(idA)));assertFalse(journal.has(String.valueOf(idB)));}
            long until=SystemClock.elapsedRealtime()+100000;boolean received=false;
            while(SystemClock.elapsedRealtime()<until){assertFalse("Cancelled notification received",active(nm,idB));if(active(nm,idA)){received=true;break;}SystemClock.sleep(500);}
            assertTrue("No real system notification received (mode="+a.optString("actualMode")+")",received);
            long grace=SystemClock.elapsedRealtime()+5000;while(SystemClock.elapsedRealtime()<grace){assertFalse("Cancelled notification appeared",active(nm,idB));SystemClock.sleep(500);}
            synchronized(FmAlarmStore.LOCK){assertFalse("Delivered row not consumed",FmAlarmStore.read(c).has(String.valueOf(idA)));}
        } finally {cancel(c,b);cancel(c,a);}
    }

    @Test public void simulatedBootHandlerReplansMissingOperationAndSkipsCancelledAndPast()throws Exception{
        Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.doula.ovin.testsim.c8",c.getPackageName());
        if(Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(c.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
        assertTrue(FmAlarmReceiver.allowed(c,null));NotificationManager nm=FmAlarmReceiver.manager(c);assertNotNull(nm);
        AlarmManager am=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);assertNotNull(am);
        boolean exact=FmAlarmStore.exactAllowed(am);long deadline=System.currentTimeMillis()+35000;
        JSONObject a=create(c,"boot-handler-replan",deadline,exact),b=create(c,"boot-handler-cancel",deadline,exact),past=create(c,"boot-handler-past",deadline,exact);
        int idA=a.getInt("id"),idB=b.getInt("id"),idPast=past.getInt("id");assertNotEquals(idA,idB);assertNotEquals(idA,idPast);assertNotEquals(idB,idPast);
        try{
           install(c,a);install(c,b);install(c,past);cancel(c,b);
           synchronized(FmAlarmStore.LOCK){
               // Simulation de perte de l'opération OS, journal A conservé.
               FmAlarmStore.cancel(c,a);assertNull(FmAlarmStore.operation(c,a,PendingIntent.FLAG_NO_CREATE));
               FmAlarmStore.cancel(c,past);assertNull(FmAlarmStore.operation(c,past,PendingIntent.FLAG_NO_CREATE));
               JSONObject j=FmAlarmStore.read(c);assertTrue(j.has(String.valueOf(idA)));assertFalse(j.has(String.valueOf(idB)));
               JSONObject row=j.getJSONObject(String.valueOf(idPast));row.put("triggerAtMs",System.currentTimeMillis()-1000);j.put(String.valueOf(idPast),row);assertTrue(FmAlarmStore.write(c,j));
           }
           // Invocation directe du vrai handler, PAS broadcast OS, PAS reboot.
           new FmAlarmBootReceiver().onReceive(c,new Intent(Intent.ACTION_BOOT_COMPLETED));
           synchronized(FmAlarmStore.LOCK){JSONObject j=FmAlarmStore.read(c);assertTrue(j.has(String.valueOf(idA)));assertFalse(j.has(String.valueOf(idB)));assertFalse(j.has(String.valueOf(idPast)));String mode=j.getJSONObject(String.valueOf(idA)).getString("actualMode");assertTrue("Replanification invalide: "+mode,"exact".equals(mode)||"approximate".equals(mode));assertNotNull(FmAlarmStore.operation(c,a,PendingIntent.FLAG_NO_CREATE));}
           long end=SystemClock.elapsedRealtime()+120000;boolean received=false;
           while(SystemClock.elapsedRealtime()<end){assertFalse("Alarme annulée a sonné",active(nm,idB));assertFalse("Alarme passée a sonné",active(nm,idPast));if(active(nm,idA)){received=true;break;}SystemClock.sleep(500);}
           assertTrue("Alarme replanifiée par handler simulé non reçue",received);
           long grace=SystemClock.elapsedRealtime()+5000;while(SystemClock.elapsedRealtime()<grace){assertFalse(active(nm,idB));assertFalse(active(nm,idPast));SystemClock.sleep(500);}
           synchronized(FmAlarmStore.LOCK){assertFalse(FmAlarmStore.read(c).has(String.valueOf(idA)));}
        }finally{cancel(c,past);cancel(c,b);cancel(c,a);}
    }
}
