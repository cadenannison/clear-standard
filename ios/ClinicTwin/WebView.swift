import SwiftUI
import WebKit

/// The demo web UI, shown from Settings for the full browser experience.
struct WebView: UIViewRepresentable {
    let address: String

    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        if let url = URL(string: address) {
            view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        }
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}
}
