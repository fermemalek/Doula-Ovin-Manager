import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.doula.agrimanager',
  appName: 'Doula Ovin-Manager',
  webDir: 'dist',
  // Capacitor 8.4.1 debug bridge logs methodData by default, including encrypted archive bytes.
  android: { loggingBehavior: 'none' }
};

export default config;
