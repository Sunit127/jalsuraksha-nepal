package np.jalsuraksha.app;

import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Reports whether this phone will actually ring for a flood alarm with the
 * app closed, and opens the right settings screen to fix each problem.
 * Used by the "Phone setup" checklist (components/native/phone-setup-card.tsx).
 */
@CapacitorPlugin(name = "PhoneSetup")
public class PhoneSetupPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        NotificationManager manager = ctx.getSystemService(NotificationManager.class);
        boolean notifications = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        boolean channel = true;
        boolean dnd = false;
        if (manager != null) {
            NotificationChannel c = manager.getNotificationChannel(MainActivity.FLOOD_ALARM_CHANNEL);
            channel = c == null || c.getImportance() >= NotificationManager.IMPORTANCE_HIGH;
            dnd = c != null && c.canBypassDnd();
        }
        PowerManager power = ctx.getSystemService(PowerManager.class);
        boolean battery = power == null || power.isIgnoringBatteryOptimizations(ctx.getPackageName());

        JSObject ret = new JSObject();
        ret.put("notifications", notifications);
        ret.put("alarmChannel", channel);
        ret.put("dndBypass", dnd);
        ret.put("battery", battery);
        ret.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase());
        ret.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    /** Notification settings for the app, or the "Flood alarms" channel when asked. */
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        boolean channel = Boolean.TRUE.equals(call.getBoolean("channel", false));
        Intent intent = channel
            ? new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, MainActivity.FLOOD_ALARM_CHANNEL)
            : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        launch(intent, call);
    }

    /** Asks Android to stop putting the app to sleep (the system dialog). */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestIgnoreBattery(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
        if (!tryLaunch(intent)) {
            tryLaunch(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        launch(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())), call);
    }

    private void launch(Intent intent, PluginCall call) {
        if (!tryLaunch(intent)) {
            tryLaunch(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())));
        }
        call.resolve();
    }

    private boolean tryLaunch(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
