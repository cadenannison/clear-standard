import SwiftUI

/// One Evidence Packet: headline, recommendation, delta cards, chart, findings and receipt.
struct EvidenceView: View {
    let packet: EvidencePacket

    /// Keeps a negative amount such as -$145.4K on one line: a plain hyphen lets the line break after it.
    private func unbroken(_ text: String) -> String {
        text.replacingOccurrences(of: " -$", with: " \u{2212}$")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            FlowRow {
                Pill(text: packet.confidenceBadge)
                Pill(
                    text: "OR cameras \(packet.auditReceipt.includeCvTelemetry ? "ON" : "OFF")",
                    tint: packet.auditReceipt.includeCvTelemetry ? Theme.accent : .secondary
                )
            }
            Text(unbroken(packet.headline)).font(.title3.weight(.bold))
            Text(unbroken(packet.plainLanguageSummary)).foregroundStyle(.secondary)

            VStack(alignment: .leading, spacing: 4) {
                Kicker("Recommendation")
                Text(packet.recommendation).fontWeight(.semibold)
            }
            .padding(.leading, 12)
            .overlay(alignment: .leading) { Rectangle().fill(Theme.accent).frame(width: 3) }

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) {
                ForEach(packet.deltaCards, id: \.self) { card in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(card.label).font(.caption).foregroundStyle(.secondary)
                        Text("\(card.baselineValue) → \(Text(card.scenarioValue).bold())").font(.subheadline)
                        Text(card.deltaDisplay).font(.caption.monospaced().weight(.semibold)).foregroundStyle(color(card.sentiment))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }

            if !packet.chartSeries.isEmpty { chart }

            VStack(alignment: .leading, spacing: 12) {
                Kicker("What the twin found")
                ForEach(packet.topBottlenecks, id: \.self) { finding in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Pill(text: finding.sourceName, tint: finding.sourceSystem == "CV_SENSOR" ? Theme.accent : .secondary)
                            Spacer()
                            ProgressView(value: finding.impactScore).tint(Theme.accent).frame(width: 64)
                        }
                        Text(finding.entity).font(.footnote.monospaced().weight(.semibold))
                        Text(finding.summary).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
            }

            DisclosureGroup {
                VStack(spacing: 8) {
                    row("Simulated runs", packet.auditReceipt.iterations.formatted())
                    row("Horizon", "\(packet.auditReceipt.horizonDays) days")
                    row("Seed", "\(packet.auditReceipt.seed)")
                    row("Runtime", "\(packet.auditReceipt.runtimeMs.formatted()) ms")
                    row("Engine", packet.auditReceipt.engineMode)
                    row("Data sources", packet.auditReceipt.dataSourcesUsed.joined(separator: " · "))
                }
                .padding(.top, 8)
            } label: {
                Kicker("Evidence receipt", tint: .secondary)
            }
        }
    }

    private var chart: some View {
        let top = max(100, packet.chartSeries.flatMap { [$0.baselinePct, $0.scenarioPct] }.max() ?? 100)
        return VStack(alignment: .leading, spacing: 10) {
            Text(packet.chartTitle).font(.caption).foregroundStyle(.secondary)
            ForEach(packet.chartSeries, id: \.self) { point in
                HStack(alignment: .center, spacing: 8) {
                    Text(point.bucket).font(.caption.monospaced().weight(.semibold)).foregroundStyle(.secondary).frame(width: 30, alignment: .leading)
                    VStack(alignment: .leading, spacing: 3) {
                        bar(point.baselinePct / top, Color(.systemGray4), point.baselinePct)
                        bar(point.scenarioPct / top, Theme.accent, point.scenarioPct)
                    }
                }
            }
            HStack(spacing: 14) {
                Label("Today", systemImage: "square.fill").foregroundStyle(Color(.systemGray3))
                Label("With the change", systemImage: "square.fill").foregroundStyle(Theme.accent)
            }
            .font(.caption2)
        }
    }

    private func bar(_ share: Double, _ color: Color, _ value: Double) -> some View {
        GeometryReader { space in
            HStack(spacing: 5) {
                RoundedRectangle(cornerRadius: 3).fill(color).frame(width: max(2, (space.size.width - 40) * share))
                Text("\(value, format: .number.precision(.fractionLength(0)))%").font(.caption2.monospaced()).foregroundStyle(.secondary)
            }
        }
        .frame(height: 14)
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack(alignment: .top) {
            Text(label).foregroundStyle(.secondary)
            Spacer()
            Text(value).font(.footnote.monospaced()).multilineTextAlignment(.trailing)
        }
        .font(.footnote)
    }

    private func color(_ sentiment: String) -> Color {
        switch sentiment {
        case "positive": Theme.good
        case "negative": Theme.bad
        default: .secondary
        }
    }
}

struct Kicker: View {
    let text: String
    var tint: Color = Theme.accent
    init(_ text: String, tint: Color = Theme.accent) { (self.text, self.tint) = (text, tint) }
    var body: some View {
        Text(text.uppercased()).font(.caption2.monospaced().weight(.semibold)).tracking(1.2).foregroundStyle(tint)
    }
}

struct Pill: View {
    let text: String
    var tint: Color = .secondary
    var body: some View {
        Text(text)
            .font(.caption2.monospaced().weight(.semibold))
            .foregroundStyle(tint)
            .padding(.horizontal, 9).padding(.vertical, 5)
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(tint.opacity(0.45)))
    }
}

/// Lays children out in rows, wrapping when a row is full.
struct FlowRow: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(proposal.width ?? .infinity, subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (view, point) in zip(subviews, arrange(bounds.width, subviews).points) {
            view.place(
                at: CGPoint(x: bounds.minX + point.x, y: bounds.minY + point.y),
                proposal: ProposedViewSize(width: bounds.width, height: nil)
            )
        }
    }

    private func arrange(_ width: CGFloat, _ subviews: Subviews) -> (size: CGSize, points: [CGPoint]) {
        var (x, y, rowHeight, widest) = (CGFloat(0), CGFloat(0), CGFloat(0), CGFloat(0))
        var points: [CGPoint] = []
        for view in subviews {
            // A child wider than the row wraps its own text instead of overflowing.
            let size = view.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0, x + size.width > width {
                (x, y, rowHeight) = (0, y + rowHeight + spacing, 0)
            }
            points.append(CGPoint(x: x, y: y))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
            widest = max(widest, x - spacing)
        }
        return (CGSize(width: min(widest, width), height: y + rowHeight), points)
    }
}
