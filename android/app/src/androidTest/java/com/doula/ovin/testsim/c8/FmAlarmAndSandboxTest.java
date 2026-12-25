package com.doula.ovin.testsim.c8;

import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.fermemalek.notification.FmAlarmPolicy;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

/**
 * Instrumentation tests for FM-APK-SIM-001 (Doula Ovin sandbox C8).
 * Synthetic test fixtures only. No real farm data, no backend, no INTERNET.
 */
@RunWith(AndroidJUnit4.class)
public class FmAlarmAndSandboxTest {

    private Context ctx() {
        return InstrumentationRegistry.getInstrumentation().getTargetContext();
    }

    @Test
    public void sandboxPackageAndIsolation() throws Exception {
        Context c = ctx();
        assertEquals("com.doula.ovin.testsim.c8", c.getPackageName());

        ApplicationInfo ai = c.getPackageManager().getApplicationInfo(
            c.getPackageName(), PackageManager.GET_META_DATA);
        assertNotNull(ai.metaData);
        assertEquals("OV", ai.metaData.getString("com.fermemalek.notification.APP_ID"));
        assertEquals("allowBackup must be disabled in sandbox APK", 0,
            ai.flags & ApplicationInfo.FLAG_ALLOW_BACKUP);

        PackageInfo pi = c.getPackageManager().getPackageInfo(
            c.getPackageName(), PackageManager.GET_PERMISSIONS);
        if (pi.requestedPermissions != null) {
            for (String perm : pi.requestedPermissions) {
                assertNotEquals("INTERNET permission must be stripped",
                    "android.permission.INTERNET", perm);
            }
        }
    }

    @Test
    public void fmAlarmPolicyUnitChecks() {
        String keyA = FmAlarmPolicy.canonicalKey("OV", "FEED:test-a", "due");
        String keyB = FmAlarmPolicy.canonicalKey("OV", "FEED:test-b", "due");
        assertNotEquals(keyA, keyB);
        int idA = FmAlarmPolicy.nativeId(keyA);
        int idB = FmAlarmPolicy.nativeId(keyB);
        assertTrue(idA >= 1 && idA <= 2147483646);
        assertEquals(idA, FmAlarmPolicy.nativeId(keyA));
        assertNotEquals(idA, idB);

        FmAlarmPolicy.requireNamespace("OV", "OV", idA, keyA, "OV");
        assertEquals("approximate", FmAlarmPolicy.requestedMode(true, false, "exact"));
        assertEquals("refused", FmAlarmPolicy.requestedMode(false, true, "exact"));

        long now = 1_700_000_000_000L;
        assertEquals("future", FmAlarmPolicy.stateAt(now + 10_000L, now));
        assertEquals("due", FmAlarmPolicy.stateAt(now - 5_000L, now));
        assertEquals("expired", FmAlarmPolicy.stateAt(now - 700_000L, now));

        assertTrue(FmAlarmPolicy.mayDeliver("tok1", "tok1", keyA, keyA, now - 5_000L, now));
        assertFalse(FmAlarmPolicy.mayDeliver("tok1", "tok2", keyA, keyA, now - 5_000L, now));
    }

    @Test
    public void encryptedFileRoundTripRejectsWrongPasswordAndCorruption() throws Exception {
        Context c = ctx();
        File outFile = new File(c.getFilesDir(), "fm_test_backup_c8.enc");
        if (outFile.exists()) assertTrue(outFile.delete());

        byte[] plaintext = "{\"schema\":\"OV\",\"fixture\":true,\"animals\":[{\"id\":\"TEST-001\"}]}".getBytes(StandardCharsets.UTF_8);
        char[] goodPass = "TestSim-2026!".toCharArray();
        char[] badPass = "WrongPass-9999".toCharArray();

        byte[] salt = new byte[16];
        byte[] iv = new byte[12];
        SecureRandom rng = new SecureRandom();
        rng.nextBytes(salt);
        rng.nextBytes(iv);

        byte[] ciphertext = encryptAesGcm(plaintext, goodPass, salt, iv);
        try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(salt);
            fos.write(iv);
            fos.write(ciphertext);
        }
        assertTrue(outFile.exists());
        assertTrue(outFile.length() > salt.length + iv.length);

        byte[] disk = new byte[(int) outFile.length()];
        try (FileInputStream fis = new FileInputStream(outFile)) {
            assertEquals(disk.length, fis.read(disk));
        }
        byte[] rSalt = Arrays.copyOfRange(disk, 0, 16);
        byte[] rIv = Arrays.copyOfRange(disk, 16, 28);
        byte[] rCipher = Arrays.copyOfRange(disk, 28, disk.length);

        // Valid round-trip
        byte[] recovered = decryptAesGcm(rCipher, goodPass, rSalt, rIv);
        assertArrayEquals(plaintext, recovered);

        // Wrong password must fail
        try {
            decryptAesGcm(rCipher, badPass, rSalt, rIv);
            fail("Decryption with wrong password must throw AEADBadTagException");
        } catch (AEADBadTagException expected) {
            // PASS
        }

        // Corrupted ciphertext must fail
        byte[] tampered = Arrays.copyOf(rCipher, rCipher.length);
        tampered[0] ^= 0x01;
        try {
            decryptAesGcm(tampered, goodPass, rSalt, rIv);
            fail("Decryption of tampered ciphertext must throw AEADBadTagException");
        } catch (AEADBadTagException expected) {
            // PASS
        }

        assertTrue(outFile.delete());
    }

    @Test
    public void notificationManagerStatusReadable() {
        Context c = ctx();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        assertNotNull(nm);
        // Verify we can read active notifications list without crashing (API >= 23)
        if (Build.VERSION.SDK_INT >= 23) {
            StatusBarNotification[] active = nm.getActiveNotifications();
            assertNotNull(active);
        }
    }

    private static SecretKey deriveKey(char[] password, byte[] salt) throws Exception {
        PBEKeySpec spec = new PBEKeySpec(password, salt, 100_000, 256);
        SecretKeyFactory skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
        byte[] keyBytes = skf.generateSecret(spec).getEncoded();
        return new SecretKeySpec(keyBytes, "AES");
    }

    private static byte[] encryptAesGcm(byte[] data, char[] pass, byte[] salt, byte[] iv) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, deriveKey(pass, salt), new GCMParameterSpec(128, iv));
        return cipher.doFinal(data);
    }

    private static byte[] decryptAesGcm(byte[] data, char[] pass, byte[] salt, byte[] iv) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, deriveKey(pass, salt), new GCMParameterSpec(128, iv));
        return cipher.doFinal(data);
    }
}
