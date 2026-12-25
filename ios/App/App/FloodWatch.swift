import AVFoundation
import Capacitor
import CoreLocation
import MediaPlayer
import UIKit
import UserNotifications

/// Rings the flood siren with the app in the background or the phone locked,
/// without Apple push (which free Apple accounts cannot use).
///
/// While the watch is on, background location keeps the app running and it asks
/// the website for active alerts every few seconds. A new urgent alert posts a
/// notification with the siren and also loops the siren as media playback, which
/// is audible with the ring/silent switch on silent. The position itself is
/// never read, stored or sent.
///
/// iOS stops every app the person swipes away in the app switcher. The watch
/// cannot survive that, so it says so with a notification.
final class FloodWatch: NSObject, CLLocationManagerDelegate {
    static let shared = FloodWatch()

    private static let enabledKey = "floodwatch.enabled"
    private static let seenKey = "floodwatch.seen"
    /// {"ref", "token"} of the open SOS this phone follows, and the news already told.
    private static let sosKey = "floodwatch.sos"
    private static let sosSeenKey = "floodwatch.sosSeen"
    /// The crew member's key for asking about new missions, and those already told.
    private static let missionKey = "floodwatch.missionKey"
    private static let missionsSeenKey = "floodwatch.missionsSeen"
    private static let pollSeconds = 10
    /// Without a successful check for this long, the person is told.
    private static let stalledSeconds: TimeInterval = 30 * 60
    private static let maxSirenSeconds: TimeInterval = 180
    private static let stalledId = "floodwatch.stalled"

    private struct Feed: Decodable { let alerts: [Item] }
    private struct Item: Decodable {
        let id: String
        let title: String
        let body: String
        let urgent: Bool
        /// 0 info … 3 danger; a higher rank for a known alert rings again.
        let rank: Int
    }

    private struct SosUpdate: Decodable {
        let key: String
        let step: String
        let title: String?
        let body: String?
        let closed: Bool
    }

    private struct MissionFeed: Decodable { let missions: [Mission] }
    private struct Mission: Decodable {
        let key: String
        let title: String
        let body: String
    }

    private let location = CLLocationManager()
    private let defaults = UserDefaults.standard
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: config)
    }()
    private var timer: DispatchSourceTimer?
    private var checking = false
    private var checkingSos = false
    private var checkingMissions = false
    private var lastCheck: Date?
    private var stalledScheduledAt: Date?
    private var player: AVAudioPlayer?
    private var sirenStop: DispatchWorkItem?
    private var onPermission: (() -> Void)?
    /// Only its slider is used: iOS has no other way to change the volume.
    private let volumeView = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 1, height: 1))
    private var volumeBefore: Float?
    /// Tells the open page about a new alert (set by FloodWatchPlugin).
    var onAlertWhileOpen: ((String) -> Void)?
    var onMissionWhileOpen: ((String, String) -> Void)?

    var isEnabled: Bool { defaults.bool(forKey: Self.enabledKey) }
    var isRunning: Bool { timer != nil }
    private var sos: [String: String]? { defaults.dictionary(forKey: Self.sosKey) as? [String: String] }
    private var crewKey: String? { defaults.string(forKey: Self.missionKey) }
    var tracksMissions: Bool { crewKey != nil }
    /// Also runs without the flood alarm while the person's own SOS is open, and for rescue crews.
    private var isNeeded: Bool { isEnabled || sos != nil || tracksMissions }
    var lastCheckAt: Date? { lastCheck }
    var locationStatus: CLAuthorizationStatus { location.authorizationStatus }

    private var locationAllowed: Bool {
        locationStatus == .authorizedAlways || locationStatus == .authorizedWhenInUse
    }

    private override init() {
        super.init()
        location.delegate = self
        // iOS 16.4+ suspends background location apps that ask for less than this.
        location.desiredAccuracy = kCLLocationAccuracyHundredMeters
        location.distanceFilter = kCLDistanceFilterNone
        location.pausesLocationUpdatesAutomatically = false
        location.showsBackgroundLocationIndicator = true
        NotificationCenter.default.addObserver(
            self, selector: #selector(appOpened), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // MARK: Log

    /// What the watch did, on this phone only (Library/Caches/floodwatch.log), to
    /// find out why an alarm did or did not ring. Holds no location.
    private static let logURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("floodwatch.log")

    private func log(_ message: String) {
        let state = ["active", "inactive", "background"][UIApplication.shared.applicationState.rawValue]
        let line = "\(ISO8601DateFormatter().string(from: Date())) [\(state)] \(message)\n"
        var text = (try? String(contentsOf: Self.logURL, encoding: .utf8)) ?? ""
        if text.count > 60_000 { text = String(text.suffix(30_000)) }
        // Readable while the phone is locked, or logging would stop there.
        try? Data((text + line).utf8).write(to: Self.logURL, options: .completeFileProtectionUntilFirstUserAuthentication)
    }

    // MARK: On / off (main thread)

    /// Asks for the permissions it needs, then starts. Calls back when settled.
    func enable(completion: @escaping () -> Void) {
        start(set: { self.defaults.set(true, forKey: Self.enabledKey) }, completion: completion)
    }

    /// Tells the person about their own SOS (team assigned, on the way, arrived, …) until it is closed.
    func trackSos(ref: String, token: String, completion: @escaping () -> Void) {
        start(
            set: {
                if self.sos?["ref"] != ref { self.defaults.removeObject(forKey: Self.sosSeenKey) }
                self.defaults.set(["ref": ref, "token": token], forKey: Self.sosKey)
            }, completion: completion)
    }

    /// Tells a rescue crew member about their team's new missions until they sign out.
    func trackMissions(key: String, completion: @escaping () -> Void) {
        start(set: { self.defaults.set(key, forKey: Self.missionKey) }, completion: completion)
    }

    func untrackMissions() {
        guard tracksMissions else { return }
        log("missions off")
        defaults.removeObject(forKey: Self.missionKey)
        defaults.removeObject(forKey: Self.missionsSeenKey)
        if !isNeeded { stopRunning() }
    }

    private func start(set: @escaping () -> Void, completion: @escaping () -> Void) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in
            DispatchQueue.main.async {
                set()
                if self.locationStatus == .notDetermined {
                    self.onPermission = {
                        self.resume()
                        completion()
                    }
                    self.location.requestWhenInUseAuthorization()
                } else {
                    self.resume()
                    completion()
                }
            }
        }
    }

    func disable() {
        defaults.set(false, forKey: Self.enabledKey)
        defaults.removeObject(forKey: Self.seenKey)
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.stalledId])
        stalledScheduledAt = nil
        if !isNeeded { stopRunning() }
        stopSiren()
    }

    /// Starts again if the person had it on: at launch, on opening the app, and
    /// when iOS relaunches the app in the background after the phone moved.
    func resume() {
        log("resume enabled=\(isEnabled) sos=\(sos != nil) missions=\(tracksMissions) location=\(locationStatus.rawValue) running=\(isRunning)")
        guard isNeeded, locationAllowed else {
            stopRunning()
            return
        }
        // "Always" lets iOS bring the app back after it was stopped.
        if locationStatus == .authorizedWhenInUse { location.requestAlwaysAuthorization() }
        location.allowsBackgroundLocationUpdates = true
        location.startUpdatingLocation()
        if locationStatus == .authorizedAlways { location.startMonitoringSignificantLocationChanges() }
        guard timer == nil else { return }
        let source = DispatchSource.makeTimerSource(queue: .main)
        source.schedule(deadline: .now(), repeating: .seconds(Self.pollSeconds), leeway: .seconds(2))
        source.setEventHandler { [weak self] in
            guard let self else { return }
            if self.isEnabled { self.check() }
            self.checkSos()
            self.checkMissions()
        }
        source.resume()
        timer = source
    }

    private func stopRunning() {
        timer?.cancel()
        timer = nil
        location.stopUpdatingLocation()
        location.stopMonitoringSignificantLocationChanges()
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.stalledId])
        stalledScheduledAt = nil
    }

    /// The person swiped the app away: iOS allows no more background work.
    func appWillTerminate() {
        guard isNeeded, isRunning else { return }
        log("terminated by iOS or the person")
        if sos != nil {
            notify(
                id: "sos-closed",
                title: "No more news about your SOS · SOS को जानकारी रोकियो",
                body: "JalSuraksha was closed completely. Your SOS is still open. Open the app again to see your rescue team. एप फेरि खोल्नुहोस्।",
                sound: .default,
                after: 1)
        }
        if tracksMissions {
            notify(
                id: "missions-off",
                title: "Mission notices are OFF · उद्धार सूचना बन्द छ",
                body: "JalSuraksha was closed completely. Open it again and leave it in the background. एप फेरि खोल्नुहोस्।",
                sound: .default,
                after: 1)
        }
        guard isEnabled else { return }
        notify(
            id: Self.stalledId,
            title: "Flood alarm is OFF · बाढी अलार्म बन्द छ",
            body: "JalSuraksha was closed completely. Open it again and leave it in the background. एप फेरि खोल्नुहोस्।",
            sound: .default,
            after: 1)
    }

    // MARK: Checking for alerts

    private static let feedURL = siteURL("/api/public/alerts")
    private static let sosURL = siteURL("/api/sos/updates")
    private static let missionsURL = siteURL("/api/rescue/missions")

    private static func siteURL(_ path: String) -> URL? {
        // The site this build loads (capacitor.config.json).
        guard let file = Bundle.main.url(forResource: "capacitor.config", withExtension: "json"),
              let data = try? Data(contentsOf: file),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let site = (json["server"] as? [String: Any])?["url"] as? String
        else { return nil }
        return URL(string: path, relativeTo: URL(string: site))
    }

    private func checkSos() {
        guard !checkingSos, let sos, let url = Self.sosURL else { return }
        checkingSos = true
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(sos)
        session.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let update = status == 200 ? data.flatMap { try? JSONDecoder().decode(SosUpdate.self, from: $0) } : nil
            DispatchQueue.main.async {
                self.checkingSos = false
                // Another SOS was sent meanwhile: this answer is about the old one.
                guard self.sos == sos else { return }
                if let update {
                    self.handleSos(update)
                } else {
                    self.log("sos check failed status=\(status) \(error?.localizedDescription ?? "")")
                    if status == 404 { self.stopTrackingSos() }
                }
            }
        }.resume()
    }

    private func handleSos(_ update: SosUpdate) {
        let seen = defaults.stringArray(forKey: Self.sosSeenKey)
        if seen?.contains(update.key) != true {
            log("sos \(update.step) first=\(seen == nil)")
            defaults.set(Array(((seen ?? []) + [update.key]).suffix(40)), forKey: Self.sosSeenKey)
            // The first answer is what the page already shows; with the app open the page tells.
            if seen != nil, UIApplication.shared.applicationState != .active, let title = update.title {
                notify(id: "sos-update", title: title, body: update.body ?? "", sound: .default)
            }
        }
        if update.closed { stopTrackingSos() }
    }

    private func stopTrackingSos() {
        log("sos closed")
        defaults.removeObject(forKey: Self.sosKey)
        defaults.removeObject(forKey: Self.sosSeenKey)
        if !isNeeded { stopRunning() }
    }

    private func checkMissions() {
        guard !checkingMissions, let key = crewKey, let url = Self.missionsURL else { return }
        checkingMissions = true
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(["key": key])
        session.dataTask(with: request) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let feed = status == 200 ? data.flatMap { try? JSONDecoder().decode(MissionFeed.self, from: $0) } : nil
            DispatchQueue.main.async {
                self.checkingMissions = false
                // Signed out, or the key was renewed, meanwhile.
                guard self.crewKey == key else { return }
                if let feed {
                    self.handleMissions(feed.missions)
                    return
                }
                self.log("missions check failed status=\(status) \(error?.localizedDescription ?? "")")
                guard status == 403 else { return }
                self.untrackMissions()
                self.notify(
                    id: "missions-off",
                    title: "Mission notices are OFF · उद्धार सूचना बन्द छ",
                    body: "Open the rescue portal in JalSuraksha to turn them on again. एप खोल्नुहोस्।",
                    sound: .default)
            }
        }.resume()
    }

    private func handleMissions(_ missions: [Mission]) {
        let seen = defaults.stringArray(forKey: Self.missionsSeenKey)
        let fresh = missions.filter { seen?.contains($0.key) != true }
        guard seen == nil || !fresh.isEmpty else { return }
        log("missions new=\(fresh.count) first=\(seen == nil)")
        defaults.set(Array(((seen ?? []) + fresh.map { $0.key }).suffix(40)), forKey: Self.missionsSeenKey)
        // The first answer is what the portal already shows.
        guard seen != nil else { return }
        for mission in fresh {
            if UIApplication.shared.applicationState == .active {
                onMissionWhileOpen?(mission.title, mission.body)
            } else {
                notify(id: "mission:\(mission.key)", title: mission.title, body: mission.body, sound: .default)
            }
        }
    }

    private func check() {
        guard !checking, let url = Self.feedURL else { return }
        checking = true
        session.dataTask(with: url) { data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let ok = status == 200
            let feed = ok ? data.flatMap { try? JSONDecoder().decode(Feed.self, from: $0) } : nil
            DispatchQueue.main.async {
                self.checking = false
                guard let feed, self.isEnabled else {
                    self.log("check failed status=\(status) \(error?.localizedDescription ?? "")")
                    return
                }
                self.lastCheck = Date()
                self.postponeStalledNotice()
                self.handle(feed.alerts)
            }
        }.resume()
    }

    private func handle(_ alerts: [Item]) {
        let seen = defaults.dictionary(forKey: Self.seenKey) as? [String: Int]
        let fresh = alerts.filter { $0.rank > (seen?[$0.id] ?? -1) }
        log("check ok active=\(alerts.count) new=\(fresh.count) first=\(seen == nil)")
        defaults.set(Dictionary(alerts.map { ($0.id, $0.rank) }, uniquingKeysWith: max), forKey: Self.seenKey)
        // First check after turning it on: what is already active is not news.
        guard seen != nil else { return }
        // With the app open, the page shows the alert and rings its own siren.
        guard UIApplication.shared.applicationState != .active else {
            if let alert = fresh.first { onAlertWhileOpen?(alert.id) }
            return
        }
        for alert in fresh {
            notify(
                id: "alert:\(alert.id)", title: alert.title, body: alert.body,
                sound: alert.urgent ? UNNotificationSound(named: UNNotificationSoundName("siren.wav")) : .default)
        }
        if fresh.contains(where: { $0.urgent }) { startSiren(for: Self.maxSirenSeconds) }
    }

    /// Replaced on every successful check, so it only shows if checking stops.
    private func postponeStalledNotice() {
        if let at = stalledScheduledAt, Date().timeIntervalSince(at) < 60 { return }
        stalledScheduledAt = Date()
        notify(
            id: Self.stalledId,
            title: "Flood alarm is not checking · बाढी अलार्म रोकिएको छ",
            body: "No contact with flood alerts for 30 minutes. Check your internet and open JalSuraksha. इन्टरनेट जाँचेर एप खोल्नुहोस्।",
            sound: .default,
            after: Self.stalledSeconds)
    }

    private func notify(id: String, title: String, body: String, sound: UNNotificationSound, after: TimeInterval? = nil) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = sound
        content.threadIdentifier = "flood-alerts"
        let trigger = after.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) }
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: trigger)) { error in
            guard let error else { return }
            DispatchQueue.main.async { self.log("notification failed \(error)") }
        }
    }

    // MARK: Siren

    /// Rings this phone exactly like a real alert, from the background.
    func test(after seconds: TimeInterval) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
            guard self.isRunning else { return }
            self.notify(
                id: "alarm-test",
                title: "TEST FLOOD ALARM · परीक्षण — no danger",
                body: "This is only a test of the JalSuraksha alarm. यो परीक्षण मात्र हो।",
                sound: UNNotificationSound(named: UNNotificationSoundName("siren.wav")))
            self.startSiren(for: UIApplication.shared.applicationState == .active ? 5 : 30)
        }
    }

    private func startSiren(for seconds: TimeInterval) {
        guard let url = Bundle.main.url(forResource: "siren", withExtension: "wav") else { return }
        let audio = AVAudioSession.sharedInstance()
        do {
            // In the background iOS only lets an app start sound that mixes with others.
            try audio.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try audio.setActive(true)
            let siren = try player ?? AVAudioPlayer(contentsOf: url)
            siren.numberOfLoops = -1
            siren.volume = 1
            let playing = siren.play()
            raiseVolume(audio)
            player = siren
            log("siren playing=\(playing) volume=\(audio.outputVolume) output=\(audio.currentRoute.outputs.map { $0.portType.rawValue })")
        } catch {
            // The notification still plays the siren once.
            log("siren failed \(error)")
        }
        sirenStop?.cancel()
        let stop = DispatchWorkItem { [weak self] in self?.stopSiren() }
        sirenStop = stop
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: stop)
    }

    /// The siren plays at the media volume, which may be low or off: full volume
    /// while it rings, then back. Never into headphones, which could hurt.
    private func raiseVolume(_ audio: AVAudioSession) {
        let outputs = audio.currentRoute.outputs
        guard volumeBefore == nil, !outputs.isEmpty, outputs.allSatisfy({ $0.portType == .builtInSpeaker }) else { return }
        volumeBefore = audio.outputVolume
        setVolume(1)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.log("volume now \(audio.outputVolume)") }
    }

    private func setVolume(_ volume: Float) {
        if volumeView.superview == nil {
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
            windows.first?.addSubview(volumeView)
        }
        // The slider follows the current volume a moment after it is shown.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
            let slider = self.volumeView.subviews.compactMap { $0 as? UISlider }.first
            slider?.value = volume
            slider?.sendActions(for: .valueChanged)
        }
    }

    private func stopSiren() {
        sirenStop?.cancel()
        sirenStop = nil
        guard let siren = player else { return }
        log("siren stopped after playing=\(siren.isPlaying)")
        siren.stop()
        player = nil
        if let volume = volumeBefore {
            volumeBefore = nil
            setVolume(volume)
        }
        // Back to what AppDelegate sets for the page's own siren.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
    }

    // MARK: Events

    /// Opening the app silences the siren; the page's full-screen alarm takes over.
    @objc private func appOpened() {
        stopSiren()
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Self.stalledId])
        resume()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager.authorizationStatus != .notDetermined else { return }
        if let done = onPermission {
            onPermission = nil
            done()
        } else if isNeeded {
            resume()
        }
    }

    // Required by startUpdatingLocation. Only the background time is used.
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {}
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

/// Used by the "Phone setup" card (lib/native/flood-watch.ts).
@objc(FloodWatchPlugin)
class FloodWatchPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FloodWatchPlugin"
    let jsName = "FloodWatch"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "test", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "trackSos", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "trackMissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "untrackMissions", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        FloodWatch.shared.onAlertWhileOpen = { [weak self] id in self?.notifyListeners("alert", data: ["alertId": id]) }
        FloodWatch.shared.onMissionWhileOpen = { [weak self] title, body in
            self?.notifyListeners("mission", data: ["title": title, "body": body])
        }
    }

    @objc func status(_ call: CAPPluginCall) { DispatchQueue.main.async { self.resolveStatus(call) } }

    @objc func enable(_ call: CAPPluginCall) {
        DispatchQueue.main.async { FloodWatch.shared.enable { self.resolveStatus(call) } }
    }

    @objc func disable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            FloodWatch.shared.disable()
            self.resolveStatus(call)
        }
    }

    @objc func trackSos(_ call: CAPPluginCall) {
        guard let ref = call.getString("ref"), let token = call.getString("token") else { return call.reject("ref and token are required") }
        DispatchQueue.main.async { FloodWatch.shared.trackSos(ref: ref, token: token) { self.resolveStatus(call) } }
    }

    @objc func trackMissions(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("key is required") }
        DispatchQueue.main.async { FloodWatch.shared.trackMissions(key: key) { self.resolveStatus(call) } }
    }

    @objc func untrackMissions(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            FloodWatch.shared.untrackMissions()
            self.resolveStatus(call)
        }
    }

    @objc func test(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard FloodWatch.shared.isEnabled, FloodWatch.shared.isRunning else { return call.reject("Flood watch is off") }
            FloodWatch.shared.test(after: 15)
            call.resolve()
        }
    }

    private func resolveStatus(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            DispatchQueue.main.async {
                let watch = FloodWatch.shared
                let location: String
                switch watch.locationStatus {
                case .authorizedAlways: location = "always"
                case .authorizedWhenInUse: location = "whenInUse"
                case .notDetermined: location = "prompt"
                default: location = "denied"
                }
                call.resolve([
                    "missions": FloodWatch.shared.tracksMissions,
                    "enabled": watch.isEnabled,
                    "running": watch.isRunning,
                    "notifications": settings.authorizationStatus == .authorized,
                    "location": location,
                    "lastCheck": watch.lastCheckAt.map { $0.timeIntervalSince1970 * 1000 } ?? 0
                ])
            }
        }
    }
}
