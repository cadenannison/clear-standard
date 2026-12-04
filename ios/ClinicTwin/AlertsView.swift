import SwiftUI

/// The alert feed. The feed entries are sample content for the demo; "Send a test alert" is
/// real: it runs the OR-3 experiment and raises a notification with that result's headline.
struct AlertsView: View {
    @EnvironmentObject private var model: AppModel
    @State private var status = ""
    @State private var working = false

    struct Sample: Identifiable {
        let id = UUID()
        let symbol: String
        let tint: Color
        let title: String
        let detail: String
        let when: String
        let scenario: String
    }

    static let samples = [
        Sample(symbol: "clock.badge.exclamationmark", tint: Theme.bad, title: "OR-3 afternoon block at risk",
               detail: "Afternoon Orthopedic cases are likely to start late again.",
               when: "Today", scenario: "or3_bottleneck"),
        Sample(symbol: "shippingbox", tint: .orange, title: "Supply waste trending up",
               detail: "Opened-but-unused supplies are rising.",
               when: "Yesterday", scenario: "cv_supply_savings"),
        Sample(symbol: "person.2", tint: Theme.accent, title: "Staffing change proposed",
               detail: "A roster change touches the float nurse covering turnovers.",
               when: "Mon", scenario: "fire_sarah"),
    ]

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        send()
                    } label: {
                        Label(working ? "Running the experiment…" : "Send a test alert", systemImage: "bell.badge")
                    }
                    .disabled(working)
                    if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(.secondary) }
                } footer: {
                    Text("Runs the OR-3 experiment on the twin and notifies you 5 seconds later with its headline. Lock the phone to see it arrive; tapping it opens the evidence.")
                }
                Section {
                    ForEach(Self.samples) { alert in
                        Button {
                            model.ask(alert.scenario)
                        } label: {
                            HStack(alignment: .top, spacing: 12) {
                                Image(systemName: alert.symbol).font(.title3).foregroundStyle(alert.tint).frame(width: 28)
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack {
                                        Text(alert.title).font(.subheadline.weight(.semibold))
                                        Spacer()
                                        Text(alert.when).font(.caption).foregroundStyle(.secondary)
                                    }
                                    Text(alert.detail).font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .foregroundStyle(.primary)
                    }
                } header: {
                    Text("Recent")
                } footer: {
                    Text("Sample alerts for the demo. Tapping one runs that question on the twin.")
                }
            }
            .navigationTitle("Alerts")
        }
    }

    private func send() {
        working = true
        status = ""
        Task {
            defer { working = false }
            guard await Alerts.authorize() else {
                status = "Notifications are turned off for this app in iOS Settings."
                return
            }
            do {
                try await Alerts.raise(scenario: "or3_bottleneck", api: model.api)
                status = "Alert arrives in 5 seconds."
            } catch {
                status = "Could not run the experiment: \(error.localizedDescription)"
            }
        }
    }
}
