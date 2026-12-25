package com.fermemalek.notification;

import java.nio.charset.StandardCharsets;

/** Pure policies shared with FM JS planner. No Android SDK dependency. */
public final class FmAlarmPolicy {
    private FmAlarmPolicy() {}
    public static boolean validApp(String a){return "AG".equals(a)||"OV".equals(a)||"AM".equals(a)||"VA".equals(a)||"CO".equals(a); }
    public static final int MAX_COUNT=400;
    public static final long MIN_LEAD_MS=1500L, MAX_LATE_MS=600000L;
    private static String quote(String value) {
        if(value==null)throw new IllegalArgumentException("null key part");
        StringBuilder b=new StringBuilder().append((char)34);
        for(int i=0;i<value.length();i++){
            char c=value.charAt(i);
            if(c=='"'||c=='\\'){b.append('\\').append(c);}
            else if(c=='\b')b.append("\\b");
            else if(c=='\f')b.append("\\f");
            else if(c=='\n')b.append("\\n");
            else if(c=='\r')b.append("\\r");
            else if(c=='\t')b.append("\\t");
            else if(c<32 || (Character.isHighSurrogate(c)&&(i+1==value.length()||!Character.isLowSurrogate(value.charAt(i+1)))) || (Character.isLowSurrogate(c)&&(i==0||!Character.isHighSurrogate(value.charAt(i-1)))))b.append(String.format(java.util.Locale.ROOT,"\\u%04x",(int)c));
            else b.append(c);
        }
        return b.append('"').toString();
    }
    public static String canonicalKey(String app,String record,String occurrence){
        if(!validApp(app)||record==null||record.trim().isEmpty()||record.length()>256||occurrence==null||occurrence.trim().isEmpty()||occurrence.length()>256)throw new IllegalArgumentException("invalid key tuple");
        return "["+quote(app)+","+quote(record)+","+quote(occurrence)+"]";
    }
    public static int nativeId(String key) {
        if(key==null||key.isEmpty()||key.length()>4096) throw new IllegalArgumentException("invalid key");
        int hash=0x811c9dc5;
        for(byte b:key.getBytes(StandardCharsets.UTF_8)){hash^=(b&255);hash*=0x01000193;}
        return (int)((hash & 0xffffffffL)%2147483646L)+1;
    }
    public static String requestedMode(boolean notifications, boolean exactPermission, String requested) {
        if(!"exact".equals(requested)&&!"approximate".equals(requested)) throw new IllegalArgumentException("invalid mode");
        if(!notifications)return "refused";
        return "exact".equals(requested)&&exactPermission?"exact":"approximate";
    }
    public static String stateAt(long due,long now) {
        if(due>now+MIN_LEAD_MS)return "future";
        if(due>now)return "too-close";
        if(now-due<=MAX_LATE_MS)return "due";
        return "expired";
    }
    public static void checkRevision(long previous,long incoming,boolean sameBusinessContent) {
        if(incoming<0||incoming>9007199254740991L||incoming<previous||(incoming==previous&&!sameBusinessContent))throw new IllegalArgumentException("stale/conflicting revision");
    }
    public static void requireNamespace(String configured,String requested,int id,String key,String keyApp) {
        if(!validApp(configured)||!configured.equals(requested)||!configured.equals(keyApp)||id!=nativeId(key))throw new IllegalArgumentException("namespace/id mismatch");
    }
    public static boolean mayDeliver(String expectedToken,String suppliedToken,String key,String suppliedKey,long due,long now) {
        return expectedToken!=null&&expectedToken.equals(suppliedToken)&&key.equals(suppliedKey)&&"due".equals(stateAt(due,now));
    }
}
