package com.fermemalek.notification;
import android.Manifest;
import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Process;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.RandomAccessFile;
import java.nio.channels.FileLock;
@CapacitorPlugin(name="FmProfileQualification")
public final class FmProfileQualificationPlugin extends Plugin {
 public static final String TEST_PACKAGE="com.doula.ovin.testsim.profile.c13";
 public static final String LOCK_FILE="fm-profile-c13.lock";
 private static final Object MUTEX=new Object();
 private RandomAccessFile handle;private FileLock lease;
 private boolean allowed(){Context c=getContext();Activity a=getActivity();return c!=null&&a!=null&&Build.VERSION.SDK_INT>=28&&TEST_PACKAGE.equals(c.getPackageName())&&TEST_PACKAGE.equals(Application.getProcessName())&&"com.doula.agrimanager.MainActivity".equals(a.getComponentName().getClassName())&&(c.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0&&c.getPackageManager().checkPermission(Manifest.permission.INTERNET,TEST_PACKAGE)==PackageManager.PERMISSION_DENIED&&(c.getApplicationInfo().flags&ApplicationInfo.FLAG_ALLOW_BACKUP)==0;}
 @PluginMethod public void acquire(PluginCall call){synchronized(MUTEX){
  if(!allowed()){call.reject("Qualification profil bloquée: package, processus, debug, backup ou INTERNET inattendu.");return;}
  try{
   if(lease==null||!lease.isValid()){release();File f=new File(getContext().getNoBackupFilesDir(),LOCK_FILE);handle=new RandomAccessFile(f,"rw");lease=handle.getChannel().tryLock();if(lease==null){release();call.reject("Autre instance profil active.");return;}}
   JSObject out=new JSObject();out.put("status","qualified-test");out.put("packageId",TEST_PACKAGE);out.put("processName",Application.getProcessName());out.put("pid",Process.myPid());out.put("internetDenied",true);out.put("singleActivityLease",true);out.put("api",Build.VERSION.SDK_INT);
   PackageInfo web=WebView.getCurrentWebViewPackage();if(web!=null){out.put("webviewPackage",web.packageName);out.put("webviewVersion",web.versionName);}call.resolve(out);
  }catch(Exception e){release();call.reject("Verrou natif de profil indisponible; aucun fallback.");}
 }}
 @PluginMethod public void assertHeld(PluginCall call){synchronized(MUTEX){if(!allowed()||lease==null||!lease.isValid()||handle==null){call.reject("Lease native perdue");return;}JSObject out=new JSObject();out.put("held",true);out.put("packageId",TEST_PACKAGE);out.put("pid",Process.myPid());call.resolve(out);}}
 private void release(){try{if(lease!=null)lease.release();}catch(Exception ignored){}finally{lease=null;}try{if(handle!=null)handle.close();}catch(Exception ignored){}finally{handle=null;}}
 @Override protected void handleOnDestroy(){synchronized(MUTEX){release();}super.handleOnDestroy();}
}
