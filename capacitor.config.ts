import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android and iOS apps for JalSuraksha. They load the live website (one
 * codebase for the web and both apps) and add what browsers cannot do:
 *  - a siren notification that rings with the phone locked (Firebase Cloud
 *    Messaging; Android: channel "flood-alarm" with res/raw/siren.wav, iOS:
 *    a time-sensitive notification with siren.wav from the app bundle), and
 *  - SOS location tracking that keeps running in the background.
 *
 * Push uses a different plugin per platform: @capacitor/push-notifications on
 * Android, @capacitor-firebase/messaging on iOS (it turns the APNs token into
 * an FCM token). The two must never be installed in the same app, hence the
 * per-platform includePlugins lists.
 *
 * Google sign-in runs in the phone's own browser (@capacitor/browser) and comes
 * back through the np.jalsuraksha.app:// link (@capacitor/app), because Google
 * blocks sign-in inside a WebView.
 *
 * CAP_SERVER_URL selects the site (defaults to production). FCM_ENABLED=1 is
 * set by the build when the Firebase config file (google-services.json /
 * GoogleService-Info.plist) is present; the page reads it from the user agent
 * before registering for native push.
 */
const serverUrl = process.env.CAP_SERVER_URL || "https://jalsuraksha-nepal.vercel.app";
const fcm = process.env.FCM_ENABLED === "1";

const config: CapacitorConfig = {
  appId: "np.jalsuraksha.app",
  appName: "JalSuraksha",
  // Shown only when the site cannot be reached at launch.
  webDir: "native/www",
  server: {
    url: serverUrl,
    androidScheme: "https",
    errorPath: "index.html",
  },
  appendUserAgent: `JalSurakshaApp/1${fcm ? " fcm/1" : ""}`,
  android: {
    includePlugins: ["@capacitor/app", "@capacitor/browser", "@capacitor-community/background-geolocation", "@capacitor/push-notifications"],
    // Keeps background location updates flowing past 5 minutes
    // (capacitor-community/background-geolocation#89).
    useLegacyBridge: true,
  },
  ios: {
    includePlugins: ["@capacitor/app", "@capacitor/browser", "@capacitor-community/background-geolocation", "@capacitor-firebase/messaging"],
    // The page fills the screen; safe areas are handled in CSS (env(safe-area-inset-*)).
    contentInset: "never",
  },
  plugins: {
    // Lets the background tracker post fixes natively (WebView requests are
    // throttled in the background).
    CapacitorHttp: { enabled: false },
    PushNotifications: { presentationOptions: ["sound", "alert"] },
    // iOS, app open: show the banner and play the sound as well (the in-app
    // siren also starts for the alert).
    FirebaseMessaging: { presentationOptions: ["sound", "alert"] },
  },
};

export default config;
