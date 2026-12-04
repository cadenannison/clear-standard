import Foundation

// Mirrors the parts of contracts/schemas.py the app reads. Keys arrive in snake_case.

struct Scenario: Decodable, Identifiable, Hashable {
    let scenarioId: String
    let question: String
    let horizonDays: Int
    var id: String { scenarioId }

    /// Short labels for the five demo questions, as in the web UI.
    var label: String {
        switch scenarioId {
        case "or3_bottleneck": "Why is OR-3 running late?"
        case "fire_sarah": "Impact of losing Sarah Chen"
        case "add_staff_10pct": "+10% OR nursing staff"
        case "cv_supply_savings": "Cameras tune supply orders (18 mo)"
        case "vending_machine": "Lobby vending machine"
        default: scenarioId
        }
    }
}

struct Health: Decodable {
    let simMode: String
    let baselineSource: String
}

struct DeltaCard: Decodable, Hashable {
    let label: String
    let baselineValue: String
    let scenarioValue: String
    let deltaDisplay: String
    let sentiment: String
}

struct ChartPoint: Decodable, Hashable {
    let bucket: String
    let baselinePct: Double
    let scenarioPct: Double
}

struct Bottleneck: Decodable, Hashable {
    let sourceSystem: String
    let entity: String
    let impactScore: Double
    let summary: String

    var sourceName: String {
        switch sourceSystem {
        case "CV_SENSOR": "OR cameras"
        case "EHR": "EHR"
        case "HR": "HR"
        case "STAFFING": "Staffing"
        case "SUPPLY_CHAIN": "Supply chain"
        default: sourceSystem
        }
    }
}

struct AuditReceipt: Decodable, Hashable {
    let iterations: Int
    let horizonDays: Int
    let seed: Int
    let runtimeMs: Int
    let engineMode: String
    let includeCvTelemetry: Bool
    let dataSourcesUsed: [String]
}

struct EvidencePacket: Decodable, Hashable {
    let scenarioId: String
    let question: String
    let headline: String
    let plainLanguageSummary: String
    let recommendation: String
    let confidenceBadge: String
    let deltaCards: [DeltaCard]
    let chartTitle: String
    let chartSeries: [ChartPoint]
    let topBottlenecks: [Bottleneck]
    let auditReceipt: AuditReceipt

    /// The answer as plain text, for copying and sharing.
    var shareText: String {
        let receipt = auditReceipt
        return [
            question, "", headline, "", plainLanguageSummary, "", "Recommendation: \(recommendation)", "",
            "Evidence: \(receipt.iterations.formatted()) simulated runs, \(receipt.horizonDays) days, seed \(receipt.seed), "
                + "\(receipt.engineMode) engine, OR cameras \(receipt.includeCvTelemetry ? "on" : "off").",
        ].joined(separator: "\n")
    }
}

/// One hard-coded experiment the chat can run (contracts `ExperimentPreset`). Claude picks
/// from these; it never invents one. `overrides` is not read here, so it is not decoded.
struct ExperimentPreset: Decodable, Identifiable, Hashable {
    let experimentId: String
    let scenarioId: String
    let title: String
    let question: String
    let horizonDays: Int
    let liveOnly: Bool
    var id: String { experimentId }
}

/// What `POST /api/ask` returns (contracts `AskResponse`).
struct AskResponse: Decodable {
    let matched: Bool
    /// "claude" (routed by the LLM), "preset" (experiment id given) or "unavailable" (no LLM key).
    let router: String
    /// How the experiment differs from what was asked, or why nothing matched.
    let message: String
    let experiment: ExperimentPreset?
    let suggestions: [ExperimentPreset]
    let packet: EvidencePacket?
}

/// The orchestrator calls the app makes.
struct TwinAPI {
    let base: String

    enum Failure: LocalizedError {
        case badURL
        case status(Int, String)

        var errorDescription: String? {
            switch self {
            case .badURL: "The API address is not a valid URL."
            case .status(let code, let detail): "The API answered with status \(code). \(detail)"
            }
        }
    }

    private func url(_ path: String) throws -> URL {
        guard let url = URL(string: base.trimmingCharacters(in: .init(charactersIn: "/ ")) + path) else {
            throw Failure.badURL
        }
        return url
    }

    private func send<T: Decodable>(_ request: URLRequest) async throws -> T {
        let (data, response) = try await URLSession.shared.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard code == 200 else {
            throw Failure.status(code, String(decoding: data.prefix(200), as: UTF8.self))
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(T.self, from: data)
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        var request = URLRequest(url: try url(path))
        request.timeoutInterval = 8
        return try await send(request)
    }

    func health() async throws -> Health { try await get("/api/health") }

    func scenarios() async throws -> [Scenario] { try await get("/api/scenarios") }

    func simulate(scenario: String, cameras: Bool, iterations: Int) async throws -> EvidencePacket {
        var request = URLRequest(url: try url("/api/simulate"))
        request.httpMethod = "POST"
        request.timeoutInterval = 90
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "scenario_id": scenario, "include_cv_telemetry": cameras, "iterations": iterations,
        ])
        return try await send(request)
    }

    /// Free text (Claude picks a preset experiment) or a preset by id, then the same simulation.
    func ask(question: String = "", experimentId: String? = nil, cameras: Bool, iterations: Int) async throws -> AskResponse {
        var request = URLRequest(url: try url("/api/ask"))
        request.httpMethod = "POST"
        // Claude takes a few seconds before the simulation starts.
        request.timeoutInterval = 120
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body: [String: Any] = ["question": question, "include_cv_telemetry": cameras, "iterations": iterations]
        if let experimentId { body["experiment_id"] = experimentId }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try await send(request)
    }
}
