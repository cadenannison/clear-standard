import Foundation

/// One question put to the twin and what came back.
struct Turn: Identifiable {
    enum Feedback { case up, down }

    let id = UUID()
    /// The words shown in the question bubble: what was typed, or the scenario's question.
    let asked: String
    /// Nil when the question matched no experiment; `note` then says so.
    let scenario: Scenario?
    let cameras: Bool
    let iterations: Int
    var step = 0
    var packet: EvidencePacket?
    var error: String?
    var note: String?
    /// The thumbs under an answer. Kept on the device only; nothing is sent anywhere.
    var feedback: Feedback?
}

/// App state: where the app points, the run settings, and the conversation.
@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    enum Tab { case chat, reports, alerts, settings }

    /// Defaults suit the simulator, which shares the Mac's localhost. On a phone, set these to
    /// a host the phone can reach (Settings tab).
    static let defaultAPIURL = "http://127.0.0.1:8000"
    static let defaultWebURL = "http://localhost:3000"
    static let steps = ["Querying 5 clinic feeds", "Calibrating twin", "Simulating {n} shifts", "Verifying evidence receipt"]
    static let iterationChoices = [1_000, 10_000, 100_000]
    private static let stepPause: Duration = .milliseconds(650)

    @Published var apiURL: String { didSet { UserDefaults.standard.set(apiURL, forKey: "apiURL") } }
    @Published var webURL: String { didSet { UserDefaults.standard.set(webURL, forKey: "webURL") } }
    @Published var cameras = true
    @Published var iterations = 10_000
    @Published var tab = Tab.chat
    @Published var turns: [Turn] = []
    @Published var busy = false
    @Published var scenarios: [Scenario] = []
    @Published var health: Health?
    @Published var connectionError: String?

    var api: TwinAPI { TwinAPI(base: apiURL) }

    private init() {
        apiURL = UserDefaults.standard.string(forKey: "apiURL") ?? Self.defaultAPIURL
        webURL = UserDefaults.standard.string(forKey: "webURL") ?? Self.defaultWebURL
        // Launch argument for demos and checks: `-ask or3_bottleneck` opens on that question,
        // the same path a tapped alert takes.
        // `-tab reports|alerts|settings` opens on that tab.
        let arguments = UserDefaults.standard.volatileDomain(forName: UserDefaults.argumentDomain)
        switch arguments["tab"] as? String {
        case "reports": tab = .reports
        case _ where arguments["report"] != nil: tab = .reports
        case "alerts": tab = .alerts
        case "settings": tab = .settings
        default: break
        }
        if let scenario = arguments["ask"] as? String { ask(scenario) }
        // `-say "Why is OR-3 late?"` sends typed text through the question router.
        if let text = arguments["say"] as? String { Task { await send(text) } }
    }

    func connect() async {
        do {
            async let health = api.health()
            async let scenarios = api.scenarios()
            (self.health, self.scenarios) = try await (health, scenarios)
            connectionError = nil
        } catch {
            health = nil
            connectionError = error.localizedDescription
        }
    }

    /// Opens the Twin tab and runs a scenario by id, loading the scenario list first if needed.
    func ask(_ scenarioID: String) {
        tab = .chat
        Task {
            if scenarios.isEmpty { await connect() }
            if let scenario = scenarios.first(where: { $0.scenarioId == scenarioID }) {
                await run(scenario)
            }
        }
    }

    /// Routes a typed question to its experiment, or answers that the demo has none for it.
    func send(_ text: String) async {
        let asked = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !asked.isEmpty, !busy else { return }
        if scenarios.isEmpty { await connect() }
        if let id = QuestionRouter.route(asked), let scenario = scenarios.first(where: { $0.scenarioId == id }) {
            await run(scenario, asked: asked)
        } else {
            let note = scenarios.isEmpty ? (connectionError ?? "Can't reach the twin.") : QuestionRouter.noMatch
            turns.append(Turn(asked: asked, scenario: nil, cameras: cameras, iterations: iterations, note: note))
        }
    }

    func run(_ scenario: Scenario, asked: String? = nil, cameras override: Bool? = nil) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let turn = Turn(asked: asked ?? scenario.question, scenario: scenario, cameras: override ?? cameras, iterations: iterations)
        turns.append(turn)
        let index = turns.count - 1
        async let call = api.simulate(scenario: scenario.scenarioId, cameras: turn.cameras, iterations: turn.iterations)
        // The steps tick on a timer; the last one waits for the API.
        for step in 1..<Self.steps.count {
            try? await Task.sleep(for: Self.stepPause)
            turns[index].step = step
        }
        do {
            let packet = try await call
            turns[index].step = Self.steps.count
            try? await Task.sleep(for: Self.stepPause)
            turns[index].packet = packet
        } catch {
            turns[index].error = error.localizedDescription
        }
    }
}
