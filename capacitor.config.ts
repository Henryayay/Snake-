import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.henryayay.snakeplus',
  appName: 'SnakePLUS',
  webDir: 'dist',
  backgroundColor: '#0d0d12',
  ios: {
    contentInset: 'never',
    backgroundColor: '#0d0d12',
    allowsLinkPreview: false,
    scrollEnabled: false,
  },
};

export default config;
