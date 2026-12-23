package np.jalsuraksha.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Must match the channel id sent by the server (lib/services/fcm.ts) and the manifest default. */
    public static final String FLOOD_ALARM_CHANNEL = "flood-alarm";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneSetupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        createFloodAlarmChannel();
    }

    /**
     * Flood alerts ring like an alarm: the siren (res/raw/siren.wav) on the
     * ALARM stream, so it is loud even when notification volume is low, with
     * vibration, red light and full content on the lock screen. Android keeps
     * a channel's sound once created, so it is set up before any push arrives.
     */
    private void createFloodAlarmChannel() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            FLOOD_ALARM_CHANNEL,
            "Flood alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Flood warnings from the control centre and DHM river gauges. Rings with a siren.");
        Uri siren = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/raw/siren");
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(siren, attributes);
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[] { 0, 800, 200, 800, 200, 800, 200, 800 });
        channel.enableLights(true);
        channel.setLightColor(Color.RED);
        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }
}
