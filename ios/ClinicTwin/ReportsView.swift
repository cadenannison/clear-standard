import SwiftUI

/// Sample reports. The list (titles, schedule, dates) is mocked for the demo; opening a report
/// runs its experiment on the twin, so the figures inside are real results.
struct ReportsView: View {
    struct Report: Identifiable, Hashable {
        let id = UUID()
        let title: String
        let schedule: String
        let symbol: String
        let scenario: String
        let cameras: Bool
    }

    static let samples = [
        Report(title: "OR-3 afternoon delays", schedule: "Weekly · Mondays", symbol: "clock.badge.exclamationmark", scenario: "or3_bottleneck", cameras: true),
        Report(title: "OR-3 delays, back-office data only", schedule: "On request", symbol: "video.slash", scenario: "or3_bottleneck", cameras: false),
        Report(title: "Staffing: key float nurse", schedule: "Quarterly", symbol: "person.2", scenario: "fire_sarah", cameras: true),
        Report(title: "Staffing: +10% OR nurses", schedule: "Quarterly", symbol: "person.badge.plus", scenario: "add_staff_10pct", cameras: true),
        Report(title: "Supply waste and reorder levels", schedule: "Monthly", symbol: "shippingbox", scenario: "cv_supply_savings", cameras: true),
    ]

    /// `-report <n>` opens the nth sample report at launch.
    @State private var path: [Report] = {
        let index = UserDefaults.standard.volatileDomain(forName: UserDefaults.argumentDomain)["report"] as? String
        return index.flatMap { Int($0) }.flatMap { samples.indices.contains($0) ? [samples[$0]] : nil } ?? []
    }()

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    TwinVideo(name: "hero").listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                }
                Section {
                    ForEach(Self.samples) { report in
                        NavigationLink(value: report) {
                            Label {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(report.title)
                                    Text(report.schedule).font(.caption).foregroundStyle(.secondary)
                                }
                            } icon: {
                                Image(systemName: report.symbol).foregroundStyle(Theme.accent)
                            }
                        }
                    }
                } header: {
                    Text("Scheduled reports")
                } footer: {
                    Text("Sample list. Opening a report runs it on the twin now, so its figures are real results.")
                }
            }
            .navigationTitle("Reports")
            .navigationDestination(for: Report.self) { ReportDetail(report: $0) }
        }
    }
}

private struct ReportDetail: View {
    @EnvironmentObject private var model: AppModel
    let report: ReportsView.Report
    @State private var packet: EvidencePacket?
    @State private var failure: String?
    @State private var step = 0

    var body: some View {
        ScrollView {
            Group {
                if let packet {
                    EvidenceView(packet: packet)
                } else if let failure {
                    ContentUnavailableView("Couldn't run this report", systemImage: "wifi.exclamationmark", description: Text(failure))
                } else {
                    RunningView(step: step, iterations: 10_000)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .shadow(color: .black.opacity(0.06), radius: 14, y: 6)
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(report.title)
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard packet == nil else { return }
            do {
                async let call = model.api.simulate(scenario: report.scenario, cameras: report.cameras, iterations: 10_000)
                for next in 1..<AppModel.steps.count {
                    try? await Task.sleep(for: .milliseconds(500))
                    step = next
                }
                let result = try await call
                step = AppModel.steps.count
                try? await Task.sleep(for: .milliseconds(400))
                packet = result
            } catch {
                failure = error.localizedDescription
            }
        }
    }
}
