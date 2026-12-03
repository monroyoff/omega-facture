import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.omegafacture.billing',
  appName: 'OMEGA FACTURE',
  webDir: 'public',
  server: {
    url: 'https://omegafacture.site',
    cleartext: false,
    androidScheme: 'https',
    errorPath: 'offline.html',
    allowNavigation: [
      'omegafacture.site',
      'www.omegafacture.site',
      '*.fedapay.com',
      'checkout.fedapay.com',
      'process.fedapay.com',
      '*.supabase.co',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
    appendUserAgent: 'OmegaFactureAndroid/1.0',
  },
};

export default config;
