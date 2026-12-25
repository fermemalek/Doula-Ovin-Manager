package com.fermemalek.notification;

import android.app.AlarmManager;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.Iterator;

/** New Capacitor namespace. No bulk cancel, no request permission, no real test run. */
@CapacitorPlugin(name="FmAlarm")
public class FmAlarmPlugin extends Plugin {
    private static JSObject result(String status){JSObject o=new JSObject();o.put("status",status);return o;}
    @PluginMethod public void capabilities(PluginCall call){
        try{
            Context c=getContext();JSObject o=result(Build.VERSION.SDK_INT<24?"unsupported-api":"ok");o.put("appId",FmAlarmStore.app(c));
            o.put("notifications",FmAlarmReceiver.allowed(c,null));
            o.put("exact",FmAlarmStore.exactAllowed((AlarmManager)c.getSystemService(Context.ALARM_SERVICE)));
            o.put("unknownState",FmAlarmStore.blocked(c));call.resolve(o);
        }catch(Exception e){call.resolve(result("refused"));}
    }
    @PluginMethod public void schedule(PluginCall call){
        Context c=getContext();if(Build.VERSION.SDK_INT<24){call.resolve(result("unsupported-api"));return;}synchronized(FmAlarmStore.LOCK){
            JSONObject row=null;boolean attempted=false,committed=false;
            try{
                if(FmAlarmStore.blocked(c)){call.resolve(result("state-unknown"));return;}
                row=FmAlarmStore.validate(c,call.getData(),true);
                JSONObject old=FmAlarmStore.read(c);FmAlarmStore.validateStored(c,old);
                String slot=String.valueOf(row.getInt("id"));
                if(FmAlarmStore.hasCollision(old,row))throw new IllegalArgumentException("ID collision");
                JSONObject previous=old.optJSONObject(slot);
                if(previous!=null)FmAlarmPolicy.checkRevision(previous.getLong("revision"),row.getLong("revision"),FmAlarmStore.sameBusiness(previous,row));
                else if(old.length()>=FmAlarmPolicy.MAX_COUNT)throw new IllegalArgumentException("limit");
                JSONObject next=FmAlarmStore.clone(old);
                attempted=true;String mode=FmAlarmStore.schedule(c,row);
                if("refused".equals(mode)){call.resolve(result("refused-permission"));return;}
                row.put("actualMode",mode);next.put(slot,row);
                // New token distinct from old: install new first, commit atomically, only then retire old.
                if(!FmAlarmStore.write(c,next)){
                    try{FmAlarmStore.cancel(c,row);}catch(Exception ignored){}
                    attempted=false;
                    boolean restored=FmAlarmStore.write(c,old);if(!restored)FmAlarmStore.fault(c);
                    call.resolve(result(restored?"refused-persistence":"state-unknown"));return;
                }
                committed=true;
                boolean cleanupPending=false;
                if(previous!=null){try{FmAlarmStore.cancel(c,previous);}catch(Exception ignored){cleanupPending=true;}}
                JSObject o=result("scheduled");o.put("mode",mode);o.put("cleanupPending",cleanupPending);call.resolve(o);
            }catch(Exception e){
                boolean unknown=committed;
                if(row!=null&&attempted&&!committed){
                    // If native schedule threw after effects, candidate token cannot deliver absent a journal.
                    try{FmAlarmStore.cancel(c,row);}catch(Exception ignored){unknown=true;}
                }
                if(unknown)FmAlarmStore.fault(c);
                call.resolve(result(unknown?"state-unknown":"refused"));
            }
        }
    }
    @PluginMethod public void cancel(PluginCall call){
        Context c=getContext();if(Build.VERSION.SDK_INT<24){call.resolve(result("unsupported-api"));return;}synchronized(FmAlarmStore.LOCK){
            try{
                if(FmAlarmStore.blocked(c)){call.resolve(result("state-unknown"));return;}
                JSONObject input=call.getData();String a=FmAlarmStore.str(input,"appId",2),key=FmAlarmStore.str(input,"key",4096);
                int id=(int)FmAlarmStore.integer(input,"id",1,2147483646L);
                JSONArray tuple=new JSONArray(key);
                if(tuple.length()!=3||!key.equals(FmAlarmPolicy.canonicalKey(tuple.getString(0),tuple.getString(1),tuple.getString(2))))throw new IllegalArgumentException("key");
                FmAlarmPolicy.requireNamespace(FmAlarmStore.app(c),a,id,key,tuple.getString(0));
                JSONObject old=FmAlarmStore.read(c);FmAlarmStore.validateStored(c,old);String slot=String.valueOf(id);
                JSONObject previous=old.optJSONObject(slot);
                if(previous==null){call.resolve(result("absent"));return;}
                if(!key.equals(previous.getString("key")))throw new IllegalArgumentException("collision");
                JSONObject next=FmAlarmStore.clone(old);next.remove(slot);
                if(!FmAlarmStore.write(c,next)){
                    boolean restored=FmAlarmStore.write(c,old);if(!restored)FmAlarmStore.fault(c);
                    call.resolve(result(restored?"refused-persistence":"state-unknown"));return;
                }
                // Even if PendingIntent cleanup fails, receipt checks the journal and drops the stale token.
                boolean cleanupPending=false;
                try{FmAlarmStore.cancel(c,previous);}catch(Exception e){cleanupPending=true;}
                FmAlarmReceiver.dismiss(c,id);
                JSObject o=result("cancelled");o.put("cleanupPending",cleanupPending);call.resolve(o);
            }catch(Exception e){call.resolve(result("refused"));}
        }
    }
    @PluginMethod public void listManaged(PluginCall call){
        Context c=getContext();if(Build.VERSION.SDK_INT<24){call.resolve(result("unsupported-api"));return;}synchronized(FmAlarmStore.LOCK){
            try{
                JSONObject all=FmAlarmStore.read(c);FmAlarmStore.validateStored(c,all);
                JSONArray rows=new JSONArray();Iterator<String> keys=all.keys();
                while(keys.hasNext()){
                    JSONObject r=all.getJSONObject(keys.next());
                    rows.put(new JSONObject().put("appId",r.getString("appId")).put("key",r.getString("key"))
                        .put("id",r.getInt("id")).put("revision",r.getLong("revision"))
                        .put("triggerAtMs",r.getLong("triggerAtMs")).put("title",r.getString("title"))
                        .put("requestedMode",r.getString("requestedMode")).put("actualMode",r.optString("actualMode","unknown"))
                        .put("requestedUrgent",r.getBoolean("requestedUrgent")).put("urgent",r.getBoolean("urgent"))
                        .put("silent",r.getBoolean("silent")));
                }
                JSObject out=result(FmAlarmStore.blocked(c)?"state-unknown":"journal-only");out.put("rows",rows);call.resolve(out);
            }catch(Exception e){call.resolve(result("state-unknown"));}
        }
    }
}
