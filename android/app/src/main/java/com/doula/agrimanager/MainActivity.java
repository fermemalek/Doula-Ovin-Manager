package com.doula.agrimanager;

import android.os.Bundle;
import com.fermemalek.notification.FmAlarmPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FmAlarmPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
