package com.doula.agrimanager;

import android.os.Bundle;
import com.fermemalek.notification.FmAlarmPlugin;
import com.fermemalek.notification.FmBackupDocumentsPlugin;
import com.fermemalek.notification.FmLegacyFixturePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FmAlarmPlugin.class);
        registerPlugin(FmBackupDocumentsPlugin.class);
        registerPlugin(FmLegacyFixturePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
