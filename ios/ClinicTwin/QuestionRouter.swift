import Foundation
import JavaScriptCore

/// Typed question -> scenario id, or nil when the demo has no experiment for it.
///
/// This runs the web UI's own router (`Router/router.js`, generated from
/// `web/src/lib/router.ts`), so the phone and the browser accept and refuse the same questions.
enum QuestionRouter {
    static let noMatch = "The demo twin can’t answer that one. It runs five experiments today: why OR-3 runs late, losing Sarah Chen, adding 10% OR nursing staff, camera-tuned supply reordering, and the lobby vending machine. Try one of the suggested questions."

    private static let exports: JSValue? = {
        guard let url = Bundle.main.url(forResource: "router", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8),
              let context = JSContext()
        else { return nil }
        context.evaluateScript("var exports = {};")
        context.evaluateScript(source)
        return context.objectForKeyedSubscript("exports")
    }()

    static func route(_ text: String) -> String? {
        guard let result = exports?.invokeMethod("routeQuestion", withArguments: [text]), result.isString else {
            return nil
        }
        return result.toString()
    }
}
