package com.fermemalek.notification;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.UUID;
import java.util.Iterator;

/** Credential-protected store, one namespace per APK. Serialize plugin/receivers in default process. */
final class FmAlarmStore {
    static final Object LOCK=new Object();
    static final String PREFS="fm_notification_native_v1", KEY="alarms", META="com.fermemalek.notification.APP_ID";
    static final String ACTION="com.fermemalek.notification.FIRE_V1";
    private static volatile boolean runtimeFault=false;
    private FmAlarmStore(){}
    static String app(Context c) throws Exception {
        ApplicationInfo info=c.getPackageManager().getApplicationInfo(c.getPackageName(),PackageManager.GET_META_DATA);
        String a=info.metaData==null?null:info.metaData.getString(META);
        if(!FmAlarmPolicy.validApp(a))throw new IllegalStateException("FM_NOTIF app namespace unconfigured");
        return a;
    }
    static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
    static JSONObject read(Context c) throws Exception {return new JSONObject(prefs(c).getString(KEY,"{}"));}
    static boolean write(Context c,JSONObject data){return prefs(c).edit().putString(KEY,data.toString()).commit();}
    static boolean blocked(Context c){return runtimeFault||prefs(c).getBoolean("unknown_state",false);}
    static void fault(Context c){runtimeFault=true;prefs(c).edit().putBoolean("unknown_state",true).commit();}
    static JSONObject clone(JSONObject o)throws Exception{return new JSONObject(o.toString());}
    static String str(JSONObject o,String k,int max)throws Exception{Object v=o.get(k);if(!(v instanceof String)||((String)v).isEmpty()||((String)v).length()>max)throw new IllegalArgumentException(k);return (String)v;}
    static boolean bool(JSONObject o,String k)throws Exception{Object v=o.get(k);if(!(v instanceof Boolean))throw new IllegalArgumentException(k);return (Boolean)v;}
    static long integer(JSONObject o,String k,long min,long max)throws Exception{Object v=o.get(k);if(!(v instanceof Number))throw new IllegalArgumentException(k);double d=((Number)v).doubleValue();if((Double.isNaN(d)||Double.isInfinite(d))||Math.floor(d)!=d||d<min||d>max)throw new IllegalArgumentException(k);return ((Number)v).longValue();}
    static JSONObject validate(Context c,JSONObject input,boolean checkLead)throws Exception {
        String a=str(input,"appId",2),key=str(input,"key",4096);JSONArray tuple=new JSONArray(key);
        if(tuple.length()!=3)throw new IllegalArgumentException("key tuple");for(int i=0;i<3;i++){Object x=tuple.get(i);if(!(x instanceof String)||((String)x).trim().isEmpty()||((String)x).length()>256)throw new IllegalArgumentException("key field");}
        if(!key.equals(FmAlarmPolicy.canonicalKey(tuple.getString(0),tuple.getString(1),tuple.getString(2))))throw new IllegalArgumentException("noncanonical key");
        int id=(int)integer(input,"id",1,2147483646L);FmAlarmPolicy.requireNamespace(app(c),a,id,key,tuple.getString(0));
        long rev=integer(input,"revision",0,9007199254740991L),due=integer(input,"triggerAtMs",0,253402300799999L);
        if(checkLead&&!"future".equals(FmAlarmPolicy.stateAt(due,System.currentTimeMillis())))throw new IllegalArgumentException("deadline expired/too close");
        String mode=str(input,"mode",16);FmAlarmPolicy.requestedMode(true,true,mode);
        if(!bool(input,"approved")||!"scheduled".equals(str(input,"status",16)))throw new IllegalArgumentException("not approved");
        String title=str(input,"title",256); boolean silent=bool(input,"silent"),urgent=bool(input,"urgent");
        return new JSONObject().put("appId",a).put("key",key).put("id",id).put("revision",rev).put("triggerAtMs",due)
            .put("requestedMode",mode).put("title",title).put("requestedUrgent",bool(input,"requestedUrgent")).put("silent",silent).put("urgent",urgent&&!silent).put("token",UUID.randomUUID().toString());
    }
    static boolean sameBusiness(JSONObject a,JSONObject b)throws Exception{return a.getLong("triggerAtMs")==b.getLong("triggerAtMs")&&a.getString("title").equals(b.getString("title"))&&a.getBoolean("requestedUrgent")==b.getBoolean("requestedUrgent");}
    static PendingIntent operation(Context c,JSONObject row,int flags)throws Exception{
        Intent i=new Intent(c,FmAlarmReceiver.class).setAction(ACTION)
            .setData(Uri.parse("fmnotif://"+row.getString("appId")+"/"+row.getInt("id")+"/"+row.getString("token")))
            .putExtra("key",row.getString("key")).putExtra("id",row.getInt("id")).putExtra("appId",row.getString("appId")).putExtra("token",row.getString("token"));
        return PendingIntent.getBroadcast(c,row.getInt("id"),i,flags|PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent launch(Context c,JSONObject row)throws Exception{
        Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());if(i==null)throw new IllegalStateException("no launcher");
        return PendingIntent.getActivity(c,row.getInt("id"),i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static boolean exactAllowed(AlarmManager am){return Build.VERSION.SDK_INT>=24&&am!=null&&(Build.VERSION.SDK_INT<31||am.canScheduleExactAlarms());}
    static String schedule(Context c,JSONObject row)throws Exception{
        if(Build.VERSION.SDK_INT<24)return "refused";
        AlarmManager am=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);if(am==null)throw new IllegalStateException("alarm service absent");
        String channel=FmAlarmReceiver.channelId(row);FmAlarmReceiver.ensureChannel(c,row);
        String mode=FmAlarmPolicy.requestedMode(FmAlarmReceiver.allowed(c,channel),exactAllowed(am),row.getString("requestedMode"));
        if("refused".equals(mode))return mode;
        PendingIntent pi=operation(c,row,PendingIntent.FLAG_UPDATE_CURRENT);
        long due=row.getLong("triggerAtMs");
        if("exact".equals(mode)){
            try{
                // setAlarmClock only for expressly urgent, nonsilent alarm events, not generic reminders.
                if(row.getBoolean("urgent"))am.setAlarmClock(new AlarmManager.AlarmClockInfo(due,launch(c,row)),pi);
                else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,due,pi);
                return "exact";
            }catch(SecurityException denied){mode="approximate";}
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,due,pi);return mode;
    }
    static void cancel(Context c,JSONObject row)throws Exception{
        AlarmManager am=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);if(am==null)throw new IllegalStateException("alarm service absent");
        PendingIntent pi=operation(c,row,PendingIntent.FLAG_NO_CREATE);if(pi!=null){am.cancel(pi);pi.cancel();}
    }
    static boolean hasCollision(JSONObject all,JSONObject row)throws Exception{
        JSONObject old=all.optJSONObject(String.valueOf(row.getInt("id")));return old!=null&&!row.getString("key").equals(old.getString("key"));
    }
    static void validateStored(Context c,JSONObject all)throws Exception{
        if(all.length()>FmAlarmPolicy.MAX_COUNT)throw new IllegalStateException("journal max");
        Iterator<String> keys=all.keys();String a=app(c);
        while(keys.hasNext()){
            String slot=keys.next();JSONObject row=all.getJSONObject(slot);
            String key=str(row,"key",4096);int id=(int)integer(row,"id",1,2147483646L);
            JSONArray tuple=new JSONArray(key);
            if(tuple.length()!=3||!slot.equals(String.valueOf(id))||!key.equals(FmAlarmPolicy.canonicalKey(tuple.getString(0),tuple.getString(1),tuple.getString(2))))throw new IllegalStateException("journal key");
            FmAlarmPolicy.requireNamespace(a,str(row,"appId",2),id,key,tuple.getString(0));
            str(row,"token",64);str(row,"title",256);integer(row,"revision",0,9007199254740991L);integer(row,"triggerAtMs",0,253402300799999L);
            bool(row,"silent");bool(row,"urgent");bool(row,"requestedUrgent");
            FmAlarmPolicy.requestedMode(true,true,str(row,"requestedMode",16));
        }
    }
}
