import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { registerDevice } from './api';

/**
 * Registers this device for "new booking" alerts (staff only). Needs a real device build with an EAS project id
 * (`extra.eas.projectId` in app.json); in Expo Go on Android or on web it quietly does nothing.
 * Fails silently by design: push is a convenience, the app works without it.
 */
export async function registerForPush(): Promise<void> {
  try {
    if (Platform.OS === 'web') return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!projectId) return;
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.DEFAULT });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await registerDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch { /* ignore */ }
}
