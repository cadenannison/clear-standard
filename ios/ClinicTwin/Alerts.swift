import Foundation
import UserNotifications

/// Alerts that open the app on a question.
///
/// Two sources share one payload key (`scenario_id`):
/// - a local alert the app raises after running an experiment through the API, and
/// - a remote push. `ios/push/or3.apns` is a sample to send to the simulator. Delivery to real
///   phones needs an Apple Developer push key and a sender, neither of which is in this repo.
enum Alerts {
    static let scenarioKey = "scenario_id"

    static func authorize() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    /// Runs the experiment and raises an alert whose text is the result's own headline.
    static func raise(scenario: String, api: TwinAPI, after seconds: TimeInterval = 5) async throws {
        let packet = try await api.simulate(scenario: scenario, cameras: true, iterations: 10_000)
        let content = UNMutableNotificationContent()
        content.title = "Clinic twin finding"
        content.subtitle = "Tap to see the evidence"
        content.body = packet.headline
        content.sound = .default
        content.userInfo = [scenarioKey: packet.scenarioId]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        try await UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: trigger)
        )
    }
}
