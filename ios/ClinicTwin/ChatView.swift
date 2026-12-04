import SwiftUI

/// The Twin tab: type a question or pick a suggestion, then read the evidence that comes back.
struct ChatView: View {
    @EnvironmentObject private var model: AppModel
    @State private var draft = ""
    @FocusState private var typing: Bool

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        if model.turns.isEmpty { intro }
                        ForEach($model.turns) { $turn in
                            TurnView(turn: $turn).id(turn.id)
                        }
                    }
                    .padding(16)
                }
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: model.turns.count) {
                    if let last = model.turns.last { withAnimation { proxy.scrollTo(last.id, anchor: .top) } }
                }
            }
            .background(Color(.systemGroupedBackground))
            .safeAreaInset(edge: .bottom) { composer }
            .navigationTitle("Digital Twin")
            .navigationBarTitleDisplayMode(model.turns.isEmpty ? .large : .inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { status }
                ToolbarItem(placement: .topBarTrailing) { runSettings }
            }
        }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Each answer comes from thousands of simulated shifts of this clinic. Ask about delays, staffing, supplies or costs, or pick a question below.")
                .foregroundStyle(.secondary)
            if let problem = model.connectionError {
                VStack(alignment: .leading, spacing: 6) {
                    Label("Can't reach the twin", systemImage: "wifi.exclamationmark").font(.subheadline.weight(.semibold))
                    Text(problem).font(.footnote).foregroundStyle(.secondary)
                    Button("Try again") { Task { await model.connect() } }.font(.footnote.weight(.semibold))
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
    }

    private var status: some View {
        HStack(spacing: 6) {
            Circle().fill(model.health == nil ? Color.orange : Theme.good).frame(width: 8, height: 8)
            Text(model.health.map { "\($0.simMode) engine" } ?? "offline").font(.caption.monospaced())
        }
        .fixedSize()
        .padding(.horizontal, 4)
        .accessibilityLabel(model.health.map { "Connected, \($0.simMode) engine" } ?? "Not connected")
    }

    private var runSettings: some View {
        Menu {
            Toggle("OR camera sensors", isOn: $model.cameras)
            Picker("Simulated shifts", selection: $model.iterations) {
                ForEach(AppModel.iterationChoices, id: \.self) { Text($0.formatted()).tag($0) }
            }
            if !model.turns.isEmpty {
                Button("New conversation", systemImage: "square.and.pencil") { model.turns = [] }.disabled(model.busy)
            }
        } label: {
            Label("Run settings", systemImage: model.cameras ? "video.fill" : "video.slash")
        }
    }

    /// Suggestions over a message field with a send button.
    private var composer: some View {
        VStack(spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(model.scenarios) { scenario in
                        Button(scenario.label) { Task { await model.run(scenario) } }
                            .font(.footnote)
                            .buttonStyle(.bordered)
                            .buttonBorderShape(.capsule)
                            .tint(.primary)
                            .disabled(model.busy)
                    }
                }
                .padding(.horizontal, 16)
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Ask about delays, staffing, supplies…", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .focused($typing)
                    .submitLabel(.send)
                    .onSubmit(send)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color(.separator).opacity(0.6)))
                Button(action: send) {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .background(canSend ? Theme.accent : Color(.systemGray3), in: Circle())
                }
                .disabled(!canSend)
                .accessibilityLabel("Send")
            }
            .padding(.horizontal, 16)
        }
        .padding(.top, 10)
        .padding(.bottom, 8)
        .background(.bar)
    }

    private var canSend: Bool {
        !model.busy && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func send() {
        guard canSend else { return }
        let text = draft
        draft = ""
        typing = false
        Task { await model.send(text) }
    }
}

private struct TurnView: View {
    @EnvironmentObject private var model: AppModel
    @Binding var turn: Turn
    @State private var copied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(turn.asked)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Theme.accent.opacity(0.14), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .frame(maxWidth: .infinity, alignment: .trailing)
                .padding(.leading, 40)

            if let note = turn.note {
                Text(note).foregroundStyle(.secondary).padding(.horizontal, 4)
                if !turn.suggestions.isEmpty { suggestions }
            } else {
                if let message = turn.message {
                    Label(message, systemImage: "info.circle")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 4)
                }
                Group {
                    if let packet = turn.packet {
                        EvidenceView(packet: packet)
                    } else if let error = turn.error {
                        Label(error, systemImage: "exclamationmark.triangle").font(.subheadline).foregroundStyle(.secondary)
                    } else {
                        RunningView(step: turn.step, iterations: turn.iterations)
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                .shadow(color: .black.opacity(0.06), radius: 14, y: 6)

                if let packet = turn.packet { actions(packet) }
            }
        }
    }

    /// Experiments the twin can run instead, when the question matched none.
    private var suggestions: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(turn.suggestions.prefix(4)) { preset in
                Button { Task { await model.run(preset) } } label: {
                    Text(preset.title).font(.footnote).multilineTextAlignment(.leading)
                }
                .buttonStyle(.bordered)
                .buttonBorderShape(.capsule)
                .tint(.primary)
                .disabled(model.busy)
            }
        }
        .padding(.horizontal, 4)
    }

    /// Runs the same experiment again with the OR cameras flipped.
    private func rerun(cameras: Bool) async {
        let asked = "Same question with OR cameras \(cameras ? "ON" : "OFF")"
        if let experiment = turn.experiment {
            await model.run(experiment, asked: asked, cameras: cameras)
        } else if let scenario = turn.scenario {
            await model.run(scenario, asked: asked, cameras: cameras)
        }
    }

    /// The row under an answer: rate it, copy it, share it, or run it again the other way.
    private func actions(_ packet: EvidencePacket) -> some View {
        HStack(spacing: 4) {
            icon(turn.feedback == .up ? "hand.thumbsup.fill" : "hand.thumbsup", "Good answer", on: turn.feedback == .up) {
                turn.feedback = turn.feedback == .up ? nil : .up
            }
            icon(turn.feedback == .down ? "hand.thumbsdown.fill" : "hand.thumbsdown", "Bad answer", on: turn.feedback == .down) {
                turn.feedback = turn.feedback == .down ? nil : .down
            }
            icon(copied ? "checkmark" : "doc.on.doc", "Copy answer", on: copied) {
                UIPasteboard.general.string = packet.shareText
                copied = true
                Task { try? await Task.sleep(for: .seconds(1.6)); copied = false }
            }
            ShareLink(item: packet.shareText) {
                Image(systemName: "square.and.arrow.up").frame(width: 38, height: 34)
            }
            .accessibilityLabel("Share answer")
            if turn.experiment != nil || turn.scenario != nil {
                let other = !packet.auditReceipt.includeCvTelemetry
                Button {
                    Task { await rerun(cameras: other) }
                } label: {
                    Label("Cameras \(other ? "on" : "off")", systemImage: "arrow.triangle.2.circlepath")
                        .font(.footnote.weight(.medium))
                        .padding(.horizontal, 8).frame(height: 34)
                }
                .disabled(model.busy)
                .accessibilityLabel("Run again with cameras \(other ? "on" : "off")")
            }
            Spacer()
        }
        .font(.system(size: 15))
        .foregroundStyle(.secondary)
        .buttonStyle(.plain)
        .padding(.horizontal, 6)
    }

    private func icon(_ name: String, _ label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name)
                .foregroundStyle(on ? Theme.accent : .secondary)
                .frame(width: 38, height: 34)
                .contentTransition(.symbolEffect(.replace))
        }
        .sensoryFeedback(.selection, trigger: on)
        .accessibilityLabel(label)
    }
}

/// The "simulating" moment: the text-free twin loop over the real progress steps and a run
/// counter. The counter eases toward the total and lands on it only when the result is back.
struct RunningView: View {
    let step: Int
    let iterations: Int
    private let simulating = 2
    @State private var started: Date?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TwinVideo(name: "twin-loading")
            ForEach(Array(AppModel.steps.enumerated()), id: \.offset) { index, text in
                HStack(spacing: 10) {
                    Image(systemName: index < step ? "checkmark.circle.fill" : index == step ? "circle.dotted" : "circle")
                        .foregroundStyle(index < step ? Theme.good : index == step ? Theme.accent : Color(.systemGray3))
                        .symbolEffect(.pulse, isActive: index == step)
                    Text(text.replacingOccurrences(of: "{n}", with: iterations.formatted()))
                        .font(.footnote.monospaced())
                        .foregroundStyle(index <= step ? .primary : .secondary)
                }
            }
            TimelineView(.animation(paused: step < simulating)) { context in
                let count = count(at: context.date)
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(Text(count.formatted()).bold()) / \(iterations.formatted()) runs").font(.footnote.monospaced())
                    ProgressView(value: Double(count), total: Double(iterations)).tint(Theme.accent)
                }
            }
        }
        .onChange(of: step) { if step >= simulating, started == nil { started = .now } }
    }

    private func count(at date: Date) -> Int {
        if step >= AppModel.steps.count { return iterations }
        guard step >= simulating, let started else { return 0 }
        // Bigger runs take longer, so ease toward the total more slowly.
        let tau = 0.9 + 0.7 * max(0, log10(Double(iterations) / 1000))
        return Int(Double(iterations) * 0.97 * (1 - exp(-date.timeIntervalSince(started) / tau)))
    }
}
