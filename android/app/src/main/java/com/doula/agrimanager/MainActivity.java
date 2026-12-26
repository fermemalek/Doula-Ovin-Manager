package com.doula.agrimanager;

import android.os.Bundle;
import com.fermemalek.notification.FmProfileQualificationPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FmProfileQualificationPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
