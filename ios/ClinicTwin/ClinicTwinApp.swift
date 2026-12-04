import SwiftUI
import UserNotifications

/// iPhone client for the clinic twin. It calls only the orchestrator API (and, from Settings,
/// can show the web UI). Reports and the alert feed are sample content, labelled as such.
@main
struct ClinicTwinApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = AppModel.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .tint(Theme.accent)
                .onOpenURL { url in
                    // clinictwin://ask?scenario=<scenario_id>
                    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
                    guard url.host == "ask", let scenario = items?.first(where: { $0.name == "scenario" })?.value
                    else { return }
                    model.ask(scenario)
                }
        }
    }
}

enum Theme {
    static let accent = Color(red: 15 / 255, green: 143 / 255, blue: 176 / 255)
    static let good = Color(red: 47 / 255, green: 143 / 255, blue: 106 / 255)
    static let bad = Color(red: 194 / 255, green: 49 / 255, blue: 31 / 255)
}

struct RootView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        TabView(selection: $model.tab) {
            ChatView().tabItem { Label("Twin", systemImage: "bubble.left.and.text.bubble.right") }.tag(AppModel.Tab.chat)
            ReportsView().tabItem { Label("Reports", systemImage: "doc.text.magnifyingglass") }.tag(AppModel.Tab.reports)
            AlertsView().tabItem { Label("Alerts", systemImage: "bell") }.tag(AppModel.Tab.alerts)
            SettingsView().tabItem { Label("Settings", systemImage: "gearshape") }.tag(AppModel.Tab.settings)
        }
        .task { await model.connect() }
    }
}

/// Shows alerts while the app is open and routes a tapped alert to its question.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        let info = response.notification.request.content.userInfo
        guard let scenario = info[Alerts.scenarioKey] as? String else { return }
        await AppModel.shared.ask(scenario)
    }
}
