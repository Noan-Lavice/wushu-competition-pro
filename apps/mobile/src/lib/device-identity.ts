import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

export type DeviceKind = 'MOBILE' | 'TABLET';
export type DevicePlatform = 'ANDROID' | 'IOS' | 'WEB' | 'OTHER';

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.7.0';

export function devicePlatform(): DevicePlatform {
  if (Platform.OS === 'android') return 'ANDROID';
  if (Platform.OS === 'ios') return 'IOS';
  if (Platform.OS === 'web') return 'WEB';
  return 'OTHER';
}

export function defaultDeviceKind(): DeviceKind {
  return Device.deviceType === Device.DeviceType.TABLET ? 'TABLET' : 'MOBILE';
}

/** Nom proposé pour l'appareil (modifiable avant l'appairage). */
export function defaultDeviceName(): string {
  const name = Device.deviceName ?? Device.modelName;
  return name ? name.slice(0, 120) : Platform.OS === 'web' ? 'Navigateur de test' : 'Appareil';
}
