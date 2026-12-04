import AVFoundation
import SwiftUI

/// A muted, seamless loop of one of the bundled twin animations (see Media/README.md).
struct LoopingVideo: UIViewRepresentable {
    let name: String

    func makeUIView(context: Context) -> PlayerView { PlayerView(name: name) }
    func updateUIView(_ view: PlayerView, context: Context) {}

    final class PlayerView: UIView {
        override static var layerClass: AnyClass { AVPlayerLayer.self }
        private let player = AVQueuePlayer()
        private var looper: AVPlayerLooper?

        init(name: String) {
            super.init(frame: .zero)
            guard let url = Bundle.main.url(forResource: name, withExtension: "mp4"),
                  let layer = layer as? AVPlayerLayer
            else { return }
            // Never interrupt the user's own audio for a silent loop.
            try? AVAudioSession.sharedInstance().setCategory(.ambient, options: .mixWithOthers)
            looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
            player.isMuted = true
            layer.player = player
            layer.videoGravity = .resizeAspectFill
            if !UIAccessibility.isReduceMotionEnabled { player.play() }
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("not used") }
    }
}

/// The video with its poster underneath, so there is no blank frame before playback starts.
struct TwinVideo: View {
    let name: String
    var aspect: CGFloat = 16 / 9

    var body: some View {
        ZStack {
            if let poster = UIImage(named: "\(name)-poster.png") {
                Image(uiImage: poster).resizable().scaledToFill()
            }
            LoopingVideo(name: name)
        }
        .aspectRatio(aspect, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityHidden(true)
    }
}
