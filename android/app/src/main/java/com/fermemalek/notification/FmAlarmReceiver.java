package com.fermemalek.notification;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import org.json.JSONObject;

public class FmAlarmReceiver extends BroadcastReceiver {
    static final String NORMAL="fm_reminders_v1",SILENT="fm_silent_v1",URGENT="fm_urgent_v1";
    static String channelId(JSONObject row)throws Exception{return row.getBoolean("silent")?SILENT:row.getBoolean("urgent")?URGENT:NORMAL;}
    static NotificationManager manager(Context c){return (NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);}
    static boolean allowed(Context c,String channel){
        if(Build.VERSION.SDK_INT<24)return false; // fail closed on API22/23: no new native path
        NotificationManager m=manager(c);
        if(m==null||!m.areNotificationsEnabled())return false;
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return false;
        if(Build.VERSION.SDK_INT>=26&&channel!=null){NotificationChannel ch=m.getNotificationChannel(channel);if(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;}
        return true;
    }
    static void ensureChannel(Context c,JSONObject row)throws Exception{
        if(Build.VERSION.SDK_INT<26)return;
        NotificationManager m=manager(c);String id=channelId(row);if(m==null||m.getNotificationChannel(id)!=null)return;
        boolean silent=SILENT.equals(id),urgent=URGENT.equals(id);
        NotificationChannel ch=new NotificationChannel(id,silent?"Rappels silencieux":urgent?"Rappels urgents":"Rappels Ferme Malek",silent?NotificationManager.IMPORTANCE_LOW:urgent?NotificationManager.IMPORTANCE_HIGH:NotificationManager.IMPORTANCE_DEFAULT);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        ch.enableVibration(!silent);
        if(silent)ch.setSound(null,null);
        else if(urgent)ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        // Never override DND or a channel already configured by the user.
        m.createNotificationChannel(ch);
    }
    static void dismiss(Context c,int id){try{NotificationManager m=manager(c);if(m!=null)m.cancel("FM_NOTIFICATION",id);}catch(Exception ignored){}}
    static Notification.Builder builder(Context c,String channel){return Build.VERSION.SDK_INT>=26?new Notification.Builder(c,channel):new Notification.Builder(c);}
    static void show(Context c,JSONObject row)throws Exception{
        String channel=channelId(row);ensureChannel(c,row);if(!allowed(c,channel))return;
        int icon=c.getApplicationInfo().icon;if(icon==0)icon=android.R.drawable.ic_lock_idle_alarm;
        Notification publicVersion=builder(c,channel).setSmallIcon(icon).setContentTitle("Rappel Ferme Malek").setVisibility(Notification.VISIBILITY_PUBLIC).build();
        Notification.Builder notification=builder(c,channel).setSmallIcon(icon).setContentTitle(row.getString("title"))
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicVersion)
            .setContentIntent(FmAlarmStore.launch(c,row)).setAutoCancel(true)
            .setCategory(row.getBoolean("urgent")?Notification.CATEGORY_ALARM:Notification.CATEGORY_REMINDER);
        if(Build.VERSION.SDK_INT<26){if(row.getBoolean("silent"))notification.setSound(null).setVibrate(null);
            else notification.setDefaults(Notification.DEFAULT_SOUND|Notification.DEFAULT_VIBRATE);}
        manager(c).notify("FM_NOTIFICATION",row.getInt("id"),notification.build());
    }
    @Override public void onReceive(Context c,Intent intent){
        if(Build.VERSION.SDK_INT<24||intent==null||!FmAlarmStore.ACTION.equals(intent.getAction()))return;
        synchronized(FmAlarmStore.LOCK){try{
            if(FmAlarmStore.blocked(c)||!FmAlarmStore.app(c).equals(intent.getStringExtra("appId")))return;
            JSONObject all=FmAlarmStore.read(c);FmAlarmStore.validateStored(c,all);
            int id=intent.getIntExtra("id",-1);String slot=String.valueOf(id);JSONObject row=all.optJSONObject(slot);
            if(row==null||!row.getString("key").equals(intent.getStringExtra("key"))||!row.getString("token").equals(intent.getStringExtra("token")))return;
            long now=System.currentTimeMillis(),due=row.getLong("triggerAtMs");
            if(due>now){if("future".equals(FmAlarmPolicy.stateAt(due,now)))FmAlarmStore.schedule(c,row);return;}
            boolean deliver=FmAlarmPolicy.mayDeliver(row.getString("token"),intent.getStringExtra("token"),row.getString("key"),intent.getStringExtra("key"),due,now);
            JSONObject next=FmAlarmStore.clone(all);next.remove(slot);
            // Consume before showing, preventing a replay. Process death after consumption can lose delivery.
            if(!FmAlarmStore.write(c,next)){if(!FmAlarmStore.write(c,all))FmAlarmStore.fault(c);return;}
            if(deliver)show(c,row);
        }catch(Exception ignored){/* do not send an unverifiable alarm */}}
    }
}
