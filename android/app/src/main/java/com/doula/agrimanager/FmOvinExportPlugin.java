package com.doula.agrimanager;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.JsonReader;
import android.util.JsonToken;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.Locale;
import java.util.function.BooleanSupplier;

/** One-way local encrypted export. Does not access IndexedDB, credentials or existing documents. */
@CapacitorPlugin(name="FmOvinExport")
public final class FmOvinExportPlugin extends Plugin {
    static final int MAX_WIRE=4*1024*1024;
    static final String SCHEMA="ovin-indexeddb-v15-export-readonly-v1";
    private static final String NAME="DoulaOvin-export-v1-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9]{3}Z-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.encrypted\\.json";
    private final Object mutex=new Object();
    private boolean destroyed,preparing;
    private Operation active;
    private static final class Operation {
        final String callback,sha256;
        final byte[] bytes;
        boolean writing,workerStarted;
        Operation(String callback,String hash,byte[] bytes){this.callback=callback;this.sha256=hash;this.bytes=bytes;}
    }
    static final class FileCheck {
        final int bytes;
        final String sha256;
        FileCheck(int bytes,String hash){this.bytes=bytes;this.sha256=hash;}
    }
    private static JSObject result(String status){JSObject x=new JSObject();x.put("status",status);return x;}
    private static String hex(byte[] bytes){StringBuilder b=new StringBuilder(bytes.length*2);for(byte x:bytes)b.append(String.format(Locale.ROOT,"%02x",x&255));return b.toString();}
    private static String sha256(byte[] bytes)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(bytes));}
    private static byte[] encode(String s)throws Exception{
        if(s==null||s.length()>MAX_WIRE)throw new IllegalArgumentException();
        ByteBuffer b=StandardCharsets.UTF_8.newEncoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(s));
        if(b.remaining()>MAX_WIRE)throw new IllegalArgumentException();
        byte[] out=new byte[b.remaining()];b.get(out);return out;
    }
    /** Strict flat header only; cryptographic authentication takes place in WebCrypto before transfer. */
    static void encryptedOnly(String text)throws Exception{
        Set<String> seen=new HashSet<>();
        try(JsonReader r=new JsonReader(new StringReader(text))){
            r.setLenient(false);r.beginObject();
            while(r.hasNext()){
                String key=r.nextName();if(!seen.add(key))throw new IllegalArgumentException();
                if("version".equals(key)||"iterations".equals(key)){
                    if(r.peek()!=JsonToken.NUMBER)throw new IllegalArgumentException();
                    String value=r.nextString();
                    if(!("version".equals(key)?"1":"600000").equals(value))throw new IllegalArgumentException();
                    continue;
                }
                if(r.peek()!=JsonToken.STRING)throw new IllegalArgumentException();
                String value=r.nextString();
                switch(key){
                    case "format": if(!"FM_BACKUP_ENCRYPTED_V1".equals(value))throw new IllegalArgumentException();break;
                    case "algorithm": if(!"AES-GCM-256".equals(value))throw new IllegalArgumentException();break;
                    case "kdf": if(!"PBKDF2-HMAC-SHA256".equals(value))throw new IllegalArgumentException();break;
                    case "appId": if(!"OV".equals(value))throw new IllegalArgumentException();break;
                    case "schemaVersion": if(!SCHEMA.equals(value))throw new IllegalArgumentException();break;
                    case "salt": case "nonce": case "ciphertext":
                        byte[] decoded=Base64.decode(value,Base64.NO_WRAP);
                        try{if(!Base64.encodeToString(decoded,Base64.NO_WRAP).equals(value)||("salt".equals(key)&&decoded.length!=16)||("nonce".equals(key)&&decoded.length!=12)||("ciphertext".equals(key)&&decoded.length<=16))throw new IllegalArgumentException();}
                        finally{Arrays.fill(decoded,(byte)0);}
                        break;
                    default: throw new IllegalArgumentException();
                }
            }
            r.endObject();if(r.peek()!=JsonToken.END_DOCUMENT||seen.size()!=10)throw new IllegalArgumentException();
        }
    }
    private boolean localDocument(Uri u){
        if(u==null||!"content".equals(u.getScheme())||!DocumentsContract.isDocumentUri(getContext(),u))return false;
        String a=u.getAuthority();return "com.android.externalstorage.documents".equals(a)||"com.android.providers.downloads.documents".equals(a)||"com.android.providers.media.documents".equals(a);
    }
    private boolean current(Operation op){synchronized(mutex){return !destroyed&&active==op;}}
    static void writeStream(OutputStream out,byte[] bytes,BooleanSupplier live)throws Exception{
        if(out==null||bytes.length>MAX_WIRE)throw new IllegalStateException();
        for(int offset=0;offset<bytes.length;offset+=8192){if(!live.getAsBoolean())throw new IllegalStateException();out.write(bytes,offset,Math.min(8192,bytes.length-offset));}
        out.flush();
    }
    static FileCheck digestStream(InputStream in,BooleanSupplier live)throws Exception{
        if(in==null)throw new IllegalStateException();
        MessageDigest md=MessageDigest.getInstance("SHA-256");int total=0;
        byte[] b=new byte[8192];try{int n;while((n=in.read(b))!=-1){if(!live.getAsBoolean()||n==0||total>MAX_WIRE-n)throw new IllegalStateException();md.update(b,0,n);total+=n;}}
        finally{Arrays.fill(b,(byte)0);}
        return new FileCheck(total,hex(md.digest()));
    }
    static boolean matches(FileCheck f,int expectedBytes,String expectedHash){return f!=null&&f.bytes==expectedBytes&&f.sha256.equals(expectedHash);}
    private FileCheck reread(Uri u,Operation op)throws Exception{
        try(InputStream in=getContext().getContentResolver().openInputStream(u)){return digestStream(in,()->current(op));}
    }
    private String displayName(Uri u){
        try(Cursor c=getContext().getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c!=null&&c.moveToFirst()){String v=c.getString(0);if(v!=null&&!v.isEmpty()&&v.length()<=255&&!v.chars().anyMatch(Character::isISOControl))return v;}
        }catch(Exception ignored){}
        return null;
    }
    private void finish(Operation op,PluginCall call,JSObject success,String error){
        synchronized(mutex){
            if(active!=op||destroyed)return;
            Arrays.fill(op.bytes,(byte)0);active=null;
            if(error!=null)call.reject(error);else call.resolve(success);
        }
    }
    @PluginMethod public void createEncrypted(PluginCall call){
        Operation op=null;byte[] bytes=null;
        synchronized(mutex){
            if(destroyed||preparing||active!=null){call.getData().remove("text");call.reject("Export déjà en cours ou activité indisponible.");return;}
            preparing=true;
        }
        try{
            Object nameRaw=call.getData().get("filename"),textRaw=call.getData().get("text"),hashRaw=call.getData().get("sha256");
            call.getData().remove("text");
            if(!(nameRaw instanceof String)||!(textRaw instanceof String)||!(hashRaw instanceof String)||!((String)nameRaw).matches(NAME)||!((String)hashRaw).matches("[a-f0-9]{64}"))throw new IllegalArgumentException();
            String name=(String)nameRaw,text=(String)textRaw,hash=(String)hashRaw;
            bytes=encode(text);encryptedOnly(text);
            if(!sha256(bytes).equals(hash))throw new IllegalArgumentException();
            synchronized(mutex){
                if(destroyed||active!=null||getActivity()==null||getActivity().isFinishing()||getActivity().isDestroyed())throw new IllegalStateException();
                op=new Operation(call.getCallbackId(),hash,bytes);active=op;preparing=false;
                Intent chooser=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_LOCAL_ONLY,true).putExtra(Intent.EXTRA_TITLE,name);
                startActivityForResult(call,chooser,"created");
            }
        }catch(Exception e){
            call.getData().remove("text");
            synchronized(mutex){preparing=false;if(op!=null&&active==op)active=null;}
            if(bytes!=null)Arrays.fill(bytes,(byte)0);
            call.reject("Export chiffré refusé avant enregistrement (4 Mio maximum).");
        }
    }
    @ActivityCallback private void created(PluginCall call,ActivityResult event){
        Operation op;
        synchronized(mutex){
            op=active;
            if(call==null){if(op!=null&&!op.writing){active=null;Arrays.fill(op.bytes,(byte)0);}return;}
            if(destroyed||op==null||!op.callback.equals(call.getCallbackId())||op.writing){call.reject("Export interrompu; aucun fichier confirmé.");return;}
            if(event==null||event.getResultCode()!=Activity.RESULT_OK){active=null;Arrays.fill(op.bytes,(byte)0);call.resolve(result("cancelled"));return;}
            op.writing=true;
        }
        Uri uri=event.getData()==null?null:event.getData().getData();
        boolean local=false;try{local=localDocument(uri);}catch(Exception ignored){}
        if(!local){try{finish(op,call,null,"Destination locale non validée; aucun fichier confirmé.");}finally{Arrays.fill(op.bytes,(byte)0);}return;}
        try{
            execute(()->{
                try{
                    synchronized(mutex){if(destroyed||active!=op)return;op.workerStarted=true;}
                    try(OutputStream out=getContext().getContentResolver().openOutputStream(uri,"wt")){
                        writeStream(out,op.bytes,()->current(op));
                    }
                    if(!current(op))return;
                    FileCheck f=reread(uri,op);
                    if(!matches(f,op.bytes.length,op.sha256))throw new IllegalStateException();
                    JSObject saved=result("saved");saved.put("bytes",f.bytes);saved.put("sha256",f.sha256);
                    String name=displayName(uri);if(name!=null)saved.put("displayName",name);
                    finish(op,call,saved,null);
                }catch(Exception e){finish(op,call,null,"Fichier non vérifié; il peut être incomplet. Ne pas l'utiliser.");}
                finally{Arrays.fill(op.bytes,(byte)0);}
            });
        }catch(Exception e){try{finish(op,call,null,"Écriture non confirmée; le fichier peut être incomplet.");}finally{Arrays.fill(op.bytes,(byte)0);}}
    }
    /** Never persist ciphertext to Capacitor saved-state Bundle. Interrupted export must be retried. */
    @Override protected Bundle saveInstanceState(){return null;}
    @Override protected void handleOnDestroy(){
        synchronized(mutex){destroyed=true;preparing=false;if(active!=null&&!active.workerStarted)Arrays.fill(active.bytes,(byte)0);active=null;}
        super.handleOnDestroy();
    }
}
