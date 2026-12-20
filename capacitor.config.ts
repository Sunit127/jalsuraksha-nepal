import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android app for JalSuraksha. It loads the live website (one codebase for
 * the web and the app) and adds what browsers cannot do:
 *  - a siren notification that rings with the phone locked (FCM, channel
 *    "flood-alarm" with res/raw/siren.wav), and
 *  - SOS location tracking that keeps running in the background.
 *
 * CAP_SERVER_URL selects the site (defaults to production). FCM_ENABLED=1 is
 * set by the build when google-services.json is present; the page reads it
 * from the user agent before registering for native push.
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
    // Keeps background location updates flowing past 5 minutes
    // (capacitor-community/background-geolocation#89).
    useLegacyBridge: true,
  },
  plugins: {
    // Lets the background tracker post fixes natively (WebView requests are
    // throttled in the background).
    CapacitorHttp: { enabled: false },
    PushNotifications: { presentationOptions: ["sound", "alert"] },
  },
};

export default config;
