package com.doula.agrimanager;

import android.os.Bundle;
import com.fermemalek.notification.FmProfileQualificationPlugin;
import com.fermemalek.notification.FmBackupDocumentsPlugin;
import com.fermemalek.notification.FmLegacyFixturePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FmProfileQualificationPlugin.class);
        registerPlugin(FmBackupDocumentsPlugin.class);
        registerPlugin(FmLegacyFixturePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
