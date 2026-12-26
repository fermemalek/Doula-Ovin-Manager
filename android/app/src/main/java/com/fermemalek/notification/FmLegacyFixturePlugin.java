package com.fermemalek.notification;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

/** Strict test fixture bridge, never arbitrary V15 or production file access. */
@CapacitorPlugin(name="FmLegacyFixture")
public class FmLegacyFixturePlugin extends Plugin {
  private static final String PKG="com.doula.ovin.testsim.profile.c12", ASSET="fm_legacy_fixture.json", NAME="FM-OV-V15-FICTIF-C8.json";
  private static final String SHA="5538a6b29067d4bc6123b5235d87213054033f45dcfcb85222c609519b544039";
  private static final int LENGTH=4597;
  private final AtomicBoolean busy=new AtomicBoolean(false);
  private static JSObject result(String status){JSObject out=new JSObject();out.put("status",status);return out;}
  private boolean sandbox(){
    ApplicationInfo i=getContext().getApplicationInfo();
    return PKG.equals(getContext().getPackageName())&&(i.flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0
      &&(i.flags&ApplicationInfo.FLAG_ALLOW_BACKUP)==0
      &&getContext().getPackageManager().checkPermission(Manifest.permission.INTERNET,PKG)==PackageManager.PERMISSION_DENIED;
  }
  private boolean begin(PluginCall call){if(!sandbox()){call.reject("Recette fictive OV uniquement.");return false;}if(!busy.compareAndSet(false,true)){call.reject("Sélecteur déjà ouvert.");return false;}return true;}
  private static byte[] bounded(InputStream in)throws Exception{
    if(in==null)throw new IllegalArgumentException();
    try(InputStream stream=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){
      byte[] buf=new byte[1024];try{int n;while((n=stream.read(buf))!=-1){if(n<=0||out.size()>LENGTH-n)throw new IllegalArgumentException();out.write(buf,0,n);}return out.toByteArray();}finally{Arrays.fill(buf,(byte)0);}
    }
  }
  private static boolean exact(byte[] bytes)throws Exception{
    if(bytes.length!=LENGTH)return false;byte[] hash=MessageDigest.getInstance("SHA-256").digest(bytes);StringBuilder s=new StringBuilder(64);
    for(byte x:hash)s.append(String.format(java.util.Locale.ROOT,"%02x",x&255));Arrays.fill(hash,(byte)0);return SHA.equals(s.toString());
  }
  private byte[] fixture()throws Exception{byte[] b=bounded(getContext().getAssets().open(ASSET));if(!exact(b)){Arrays.fill(b,(byte)0);throw new IllegalArgumentException();}return b;}
  private boolean local(Uri uri){if(uri==null||!"content".equals(uri.getScheme())||!DocumentsContract.isDocumentUri(getContext(),uri))return false;String owner=uri.getAuthority();return "com.android.externalstorage.documents".equals(owner)||"com.android.providers.downloads.documents".equals(owner)||"com.android.providers.media.documents".equals(owner);}
  private boolean named(Uri uri)throws Exception{
    if(!local(uri))return false;try(Cursor cur=getContext().getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
      if(cur==null||!cur.moveToFirst())return false;String n=cur.getString(0);
      return n!=null&&n.matches("FM-OV-V15-FICTIF-C8( \\([0-9]+\\))?\\.json");
    }
  }
  private Intent chooser(String action){return new Intent(action).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_LOCAL_ONLY,true);}
  private void end(){busy.set(false);}
  @PluginMethod public void qualification(PluginCall call){
    if(!sandbox()){call.reject("Recette fictive OV uniquement.");return;}
    byte[] b=null;try{b=fixture();JSObject out=result("fixture-only");out.put("sha256",SHA);out.put("bytes",LENGTH);call.resolve(out);}catch(Exception e){call.reject("Fixture intègre indisponible.");}finally{if(b!=null)Arrays.fill(b,(byte)0);}
  }
  @PluginMethod public void createFixture(PluginCall call){if(!begin(call))return;try{startActivityForResult(call,chooser(Intent.ACTION_CREATE_DOCUMENT).putExtra(Intent.EXTRA_TITLE,NAME),"created");}catch(Exception e){end();call.reject("Sélecteur fictif indisponible.");}}
  @ActivityCallback private void created(PluginCall call,ActivityResult event){
    if(call==null){end();return;}if(event.getResultCode()!=Activity.RESULT_OK){end();call.resolve(result("cancelled"));return;}
    Uri uri=event.getData()==null?null:event.getData().getData();
    try{execute(()->{byte[] data=null,existing=null,readback=null;try{
      if(!sandbox()||!named(uri))throw new IllegalArgumentException();data=fixture();
      // Never overwrite a nonempty different local document, even with test filename.
      existing=bounded(getContext().getContentResolver().openInputStream(uri));
      if(existing.length!=0&&!Arrays.equals(existing,data))throw new IllegalArgumentException();
      try(OutputStream out=getContext().getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new IllegalStateException();out.write(data);out.flush();}
      readback=bounded(getContext().getContentResolver().openInputStream(uri));if(!Arrays.equals(readback,data))throw new IllegalStateException();
      JSObject res=result("saved");res.put("sha256",SHA);res.put("bytes",LENGTH);call.resolve(res);
    }catch(Exception e){call.reject("Fichier fictif non vérifié ou destination refusée.");}
    finally{if(data!=null)Arrays.fill(data,(byte)0);if(existing!=null)Arrays.fill(existing,(byte)0);if(readback!=null)Arrays.fill(readback,(byte)0);end();}});}catch(Exception e){end();call.reject("Écriture non confirmée.");}
  }
  @PluginMethod public void openFixture(PluginCall call){if(!begin(call))return;try{startActivityForResult(call,chooser(Intent.ACTION_OPEN_DOCUMENT),"opened");}catch(Exception e){end();call.reject("Sélecteur fictif indisponible.");}}
  @ActivityCallback private void opened(PluginCall call,ActivityResult event){
    if(call==null){end();return;}if(event.getResultCode()!=Activity.RESULT_OK){end();call.resolve(result("cancelled"));return;}
    Uri uri=event.getData()==null?null:event.getData().getData();
    try{execute(()->{byte[] data=null,expected=null;try{
      if(!sandbox()||!named(uri))throw new IllegalArgumentException();data=bounded(getContext().getContentResolver().openInputStream(uri));expected=fixture();
      if(!exact(data)||!Arrays.equals(data,expected))throw new IllegalArgumentException();
      JSObject res=result("opened");res.put("base64",Base64.encodeToString(data,Base64.NO_WRAP));res.put("sha256",SHA);res.put("bytes",LENGTH);call.resolve(res);
    }catch(Exception e){call.reject("Seul le document fictif exact de recette est autorisé.");}
    finally{if(data!=null)Arrays.fill(data,(byte)0);if(expected!=null)Arrays.fill(expected,(byte)0);end();}});}catch(Exception e){end();call.reject("Lecture non confirmée.");}
  }
}
