package np.jalsuraksha.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.Map;

/**
 * The flood alarm notification. Urgent alerts repeat the siren until the person
 * presses "Stop siren", opens or dismisses the notification, or five minutes pass.
 */
public class FloodAlarm extends BroadcastReceiver {

    /** Must match the channel id sent by the server (lib/services/fcm.ts) and the manifest default. */
    static final String CHANNEL = "flood-alarm";
    /** News about the person's own SOS (team assigned, on the way, …): the phone's normal sound. */
    static final String SOS_CHANNEL = "sos-updates";
    /** A rescue crew's new missions: the phone's normal sound. */
    static final String MISSIONS_CHANNEL = "missions";

    private static final String ACTION_SILENCE = "np.jalsuraksha.app.SILENCE_ALARM";
    private static final int NOTIFICATION_ID = 0;
    private static final long MAX_RING_MS = 5 * 60_000;

    /**
     * Flood alerts ring like an alarm: the siren (res/raw/siren.wav) on the
     * ALARM stream, so it is loud even when notification volume is low, with
     * vibration, red light and full content on the lock screen. Android keeps
     * a channel's sound once created; creating it again changes nothing.
     */
    static void createChannel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Flood alarms", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Flood warnings from the control centre and DHM river gauges. Rings with a siren.");
        Uri siren = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/siren");
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(siren, attributes);
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 800, 200, 800, 200, 800, 200, 800 });
        channel.enableLights(true);
        channel.setLightColor(Color.RED);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);

        NotificationChannel sos = new NotificationChannel(SOS_CHANNEL, "My SOS updates", NotificationManager.IMPORTANCE_HIGH);
        sos.setDescription("Tells you when your rescue team is assigned, on the way and arriving.");
        sos.enableVibration(true);
        sos.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(sos);

        NotificationChannel missions = new NotificationChannel(MISSIONS_CHANNEL, "Rescue missions", NotificationManager.IMPORTANCE_HIGH);
        missions.setDescription("For rescue teams: tells you when your team gets a new mission.");
        missions.enableVibration(true);
        missions.setVibrationPattern(new long[] { 0, 500, 200, 500, 200, 500 });
        missions.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(missions);
    }

    static void ring(Context context, String messageId, String title, String body, Map<String, String> data) {
        createChannel(context);
        Bundle alert = new Bundle();
        for (Map.Entry<String, String> entry : data.entrySet()) alert.putString(entry.getKey(), entry.getValue());
        // The push plugin opens the alert's page when it sees this key on a tap.
        alert.putString("google.message_id", messageId == null ? "flood-alarm" : messageId);
        alert.putString("alarmTitle", title == null ? "Flood alert · बाढी चेतावनी" : title);
        alert.putString("alarmBody", body == null ? "" : body);

        boolean urgent = "1".equals(data.get("urgent"));
        show(context, alert, urgent, false);
        if (!urgent) return;
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms != null) {
            alarms.setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + MAX_RING_MS,
                silenceIntent(context, alert)
            );
        }
    }

    /** "Stop siren" was pressed, or it has rung long enough: keep the alert, without the noise. */
    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle alert = intent.getExtras();
        if (!ACTION_SILENCE.equals(intent.getAction()) || alert == null) return;
        // Already opened or dismissed: do not bring it back.
        if (!isShowing(context, tag(alert))) return;
        NotificationManagerCompat.from(context).cancel(tag(alert), NOTIFICATION_ID);
        show(context, alert, false, true);
    }

    /** The app was opened: its full-screen alarm shows the alert from here on. */
    static void stopRinging(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (android.service.notification.StatusBarNotification shown : manager.getActiveNotifications()) {
            if ((shown.getNotification().flags & Notification.FLAG_INSISTENT) != 0) manager.cancel(shown.getTag(), shown.getId());
        }
    }

    private static boolean isShowing(Context context, String tag) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return false;
        for (android.service.notification.StatusBarNotification shown : manager.getActiveNotifications()) {
            if (tag.equals(shown.getTag())) return true;
        }
        return false;
    }

    private static void show(Context context, Bundle alert, boolean repeat, boolean silent) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return;

        String tag = tag(alert);
        String body = alert.getString("alarmBody", "");
        Intent open = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtras(alert);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel(alert))
            .setSmallIcon(R.drawable.ic_stat_alarm)
            .setColor(Color.RED)
            .setContentTitle(alert.getString("alarmTitle"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(isFlood(alert) ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setSilent(silent)
            .setContentIntent(
                PendingIntent.getActivity(context, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
            );
        if (repeat) builder.addAction(0, "Stop siren · साइरन रोक्नुहोस्", silenceIntent(context, alert));
        Notification notification = builder.build();
        // Repeats the channel's siren and vibration until the notification is handled.
        if (repeat) notification.flags |= Notification.FLAG_INSISTENT;
        NotificationManagerCompat.from(context).notify(tag, NOTIFICATION_ID, notification);
    }

    private static String channel(Bundle alert) {
        String kind = alert.getString("kind", "");
        return kind.equals("sos") ? SOS_CHANNEL : kind.equals("mission") ? MISSIONS_CHANNEL : CHANNEL;
    }

    private static boolean isFlood(Bundle alert) {
        return CHANNEL.equals(channel(alert));
    }

    /** One notification per alert (or SOS, or mission): an update replaces the earlier one. */
    private static String tag(Bundle alert) {
        if (!isFlood(alert)) return alert.getString("tag", "update");
        String id = alert.getString("alertId", "");
        return id.isEmpty() ? "alarm-test" : "alert:" + id;
    }

    private static PendingIntent silenceIntent(Context context, Bundle alert) {
        Intent intent = new Intent(context, FloodAlarm.class).setAction(ACTION_SILENCE).putExtras(alert);
        return PendingIntent.getBroadcast(
            context,
            tag(alert).hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
