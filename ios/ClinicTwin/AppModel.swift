import Foundation

/// One question put to the twin and what came back.
struct Turn: Identifiable {
    enum Feedback { case up, down }

    let id = UUID()
    /// The words shown in the question bubble: what was typed, or the scenario's question.
    let asked: String
    /// The base scenario that ran (chips and the on-device router), if any.
    var scenario: Scenario?
    /// The preset experiment Claude picked, or the one a suggestion ran.
    var experiment: ExperimentPreset?
    let cameras: Bool
    let iterations: Int
    var step = 0
    var packet: EvidencePacket?
    var error: String?
    /// Set when nothing ran: why the question matched no experiment.
    var note: String?
    /// Shown over an answer: how the experiment that ran differs from what was asked.
    var message: String?
    /// Experiments offered when nothing ran.
    var suggestions: [ExperimentPreset] = []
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

    /// A typed question. With the API reachable and an ANTHROPIC_API_KEY on its host, Claude picks
    /// one of the preset experiments (`POST /api/ask`). Otherwise the on-device router picks one of
    /// the five base scenarios, so the demo still answers offline. Same order as the web chat.
    func send(_ text: String) async {
        let asked = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !asked.isEmpty, !busy else { return }
        busy = true
        defer { busy = false }
        if scenarios.isEmpty { await connect() }
        let index = begin(Turn(asked: asked, cameras: cameras, iterations: iterations))
        let turn = turns[index]
        let ticker = tick(index)
        if let response = try? await api.ask(question: asked, cameras: turn.cameras, iterations: turn.iterations),
           response.router != "unavailable" {
            await apply(response, at: index, ticker: ticker)
            return
        }
        guard let id = QuestionRouter.route(asked), let scenario = scenarios.first(where: { $0.scenarioId == id }) else {
            ticker.cancel()
            turns[index].note = scenarios.isEmpty ? (connectionError ?? "Can't reach the twin.") : QuestionRouter.noMatch
            return
        }
        turns[index].scenario = scenario
        await simulate(scenario, at: index, ticker: ticker)
    }

    /// A base scenario by id (suggestion chips, alerts, `-ask`).
    func run(_ scenario: Scenario, asked: String? = nil, cameras override: Bool? = nil) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let index = begin(Turn(asked: asked ?? scenario.question, scenario: scenario, cameras: override ?? cameras, iterations: iterations))
        await simulate(scenario, at: index, ticker: tick(index))
    }

    /// A preset experiment by id: a suggestion Claude offered, or the cameras re-run of one.
    func run(_ experiment: ExperimentPreset, asked: String? = nil, cameras override: Bool? = nil) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        let index = begin(Turn(asked: asked ?? experiment.question, experiment: experiment, cameras: override ?? cameras, iterations: iterations))
        let turn = turns[index]
        let ticker = tick(index)
        do {
            let response = try await api.ask(experimentId: experiment.experimentId, cameras: turn.cameras, iterations: turn.iterations)
            await apply(response, at: index, ticker: ticker)
        } catch {
            ticker.cancel()
            turns[index].error = error.localizedDescription
        }
    }

    private func begin(_ turn: Turn) -> Int {
        turns.append(turn)
        return turns.count - 1
    }

    /// Advances the progress steps on a timer; the last one waits for the API (`land`).
    private func tick(_ index: Int) -> Task<Void, Never> {
        Task {
            for step in 1..<Self.steps.count {
                try? await Task.sleep(for: Self.stepPause)
                if Task.isCancelled { return }
                turns[index].step = step
            }
        }
    }

    /// Lets the steps finish, then completes the last one before the answer shows.
    private func land(_ index: Int, ticker: Task<Void, Never>) async {
        await ticker.value
        turns[index].step = Self.steps.count
        try? await Task.sleep(for: Self.stepPause)
    }

    private func simulate(_ scenario: Scenario, at index: Int, ticker: Task<Void, Never>) async {
        let turn = turns[index]
        do {
            let packet = try await api.simulate(scenario: scenario.scenarioId, cameras: turn.cameras, iterations: turn.iterations)
            await land(index, ticker: ticker)
            turns[index].packet = packet
        } catch {
            ticker.cancel()
            turns[index].error = error.localizedDescription
        }
    }

    private func apply(_ response: AskResponse, at index: Int, ticker: Task<Void, Never>) async {
        guard response.matched, let packet = response.packet else {
            ticker.cancel()
            turns[index].note = response.message.isEmpty ? QuestionRouter.noMatch : response.message
            turns[index].suggestions = response.suggestions
            return
        }
        await land(index, ticker: ticker)
        turns[index].experiment = response.experiment ?? turns[index].experiment
        turns[index].message = response.message.isEmpty ? nil : response.message
        turns[index].packet = packet
    }
}
