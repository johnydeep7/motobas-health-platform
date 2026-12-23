import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { registerAdminDevice, registerDevice } from './api';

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
    if (Platform.OS === 'android')
      await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.DEFAULT });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await registerDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch {
    /* ignore */
  }
}

/**
 * The same device, registered for the owner's own alerts: one push when a message arrives from /contact or /partner.
 * Called after the administrator signs in on the admin build, because the token belongs to that session. Like the
 * staff registration it does nothing on web, in Expo Go, or without an EAS project id, and it never blocks a sign-in.
 */
export async function registerAdminPush(): Promise<void> {
  try {
    if (Platform.OS === 'web') return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!projectId) return;
    if (Platform.OS === 'android')
      await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.DEFAULT });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await registerAdminDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
  } catch {
    /* ignore */
  }
}
