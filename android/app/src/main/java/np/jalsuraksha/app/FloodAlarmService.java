package np.jalsuraksha.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Receives flood alerts from Firebase, also with the app closed.
 *
 * Firebase would show the server's notification itself when the app is in the
 * background, and that plays the siren only once. Taking its "show this" marker
 * off hands every message to onMessageReceived instead, where FloodAlarm posts
 * a notification that keeps ringing. The server's message stays the same, so
 * phones with an older app version still get the single siren.
 */
public class FloodAlarmService extends MessagingService {

    private static final String TITLE = "alarmTitle";
    private static final String BODY = "alarmBody";

    @Override
    public void handleIntent(@NonNull Intent intent) {
        Bundle extras = intent.getExtras();
        if (extras != null && ("1".equals(extras.getString("gcm.n.e")) || extras.containsKey("gcm.notification.e"))) {
            // Reserved "gcm." keys are not passed on, so keep the texts under our own names.
            intent.putExtra(TITLE, text(extras, "title"));
            intent.putExtra(BODY, text(extras, "body"));
            intent.removeExtra("gcm.n.e");
            intent.removeExtra("gcm.notification.e");
        }
        super.handleIntent(intent);
    }

    private static String text(Bundle extras, String key) {
        String value = extras.getString("gcm.n." + key);
        return value != null ? value : extras.getString("gcm.notification." + key);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        // App on screen: the page shows the alert and rings its own siren. A test
        // (no alertId) has nothing to show there, so it always rings here.
        Map<String, String> data = message.getData();
        String alertId = data.get("alertId");
        boolean pageShowsIt = "sos".equals(data.get("kind")) || "mission".equals(data.get("kind")) || (alertId != null && !alertId.isEmpty());
        if (MainActivity.isOnScreen() && pageShowsIt) {
            super.onMessageReceived(message);
            return;
        }
        FloodAlarm.ring(this, message.getMessageId(), data.get(TITLE), data.get(BODY), data);
    }
}
