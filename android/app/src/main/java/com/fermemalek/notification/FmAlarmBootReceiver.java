package com.fermemalek.notification;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONObject;
import java.util.Iterator;

public class FmAlarmBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c,Intent intent){
        if(Build.VERSION.SDK_INT<24||intent==null)return;String action=intent.getAction();
        if(!Intent.ACTION_BOOT_COMPLETED.equals(action)&&!Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            &&!Intent.ACTION_TIME_CHANGED.equals(action)&&!Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            &&!"android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action))return;
        synchronized(FmAlarmStore.LOCK){try{
            if(FmAlarmStore.blocked(c))return;
            JSONObject all=FmAlarmStore.read(c);FmAlarmStore.validateStored(c,all);JSONObject next=FmAlarmStore.clone(all);
            Iterator<String> slots=all.keys();long now=System.currentTimeMillis();
            while(slots.hasNext()){
                String slot=slots.next();JSONObject row=all.getJSONObject(slot);
                if(!"future".equals(FmAlarmPolicy.stateAt(row.getLong("triggerAtMs"),now))){
                    next.remove(slot);continue; // no past notification flood
                }
                JSONObject updated=FmAlarmStore.clone(row);
                try{updated.put("actualMode",FmAlarmStore.schedule(c,row));}
                catch(Exception e){updated.put("actualMode","unknown");}
                // Failed replan is not reported as scheduled; keep business intent and actual state.
                next.put(slot,updated);
            }
            if(!FmAlarmStore.write(c,next))FmAlarmStore.fault(c);
        }catch(Exception e){FmAlarmStore.fault(c);}}
    }
}
