package np.jalsuraksha.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static volatile boolean onScreen = false;

    /** The person is looking at the app (false when it is closed, behind another app or locked). */
    static boolean isOnScreen() {
        return onScreen;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneSetupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Before any alarm arrives, so the phone's settings list it.
        FloodAlarm.createChannel(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        onScreen = true;
        // The page's own siren takes over from the notification.
        FloodAlarm.stopRinging(this);
    }

    @Override
    public void onPause() {
        onScreen = false;
        super.onPause();
    }
}
