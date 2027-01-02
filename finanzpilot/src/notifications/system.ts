import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL = 'activity';

/** Steht auf dem Sperrbildschirm. Deshalb nie Beträge, Namen oder Konten ergänzen. */
const content: Notifications.NotificationContentInput = {
  title: 'FinanzPilot',
  body: 'Neue Aktivität vorhanden. Öffne FinanzPilot, um sie anzusehen.',
};

// Solange die App offen ist, zeigt sie Neuigkeiten selbst.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Fragt das Betriebssystem um Erlaubnis. */
export async function requestPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Neue Aktivitäten',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const { granted } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  return granted;
}

export async function notifyNow(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content,
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  });
}

/** Ersetzt alle geplanten Erinnerungen. */
export async function scheduleReminders(dates: Date[]): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const date of dates) {
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
    });
  }
}
