import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Status") {
                        Text(model.health.map { "Connected · \($0.simMode) engine" } ?? "Not connected")
                    }
                    TextField("API address", text: $model.apiURL)
                    Button("Reconnect") { Task { await model.connect() } }
                } header: {
                    Text("Twin API")
                } footer: {
                    Text("The simulator can use this Mac's localhost. A phone needs an address it can reach on the network.")
                }

                Section("Defaults for new questions") {
                    Toggle("OR camera sensors", isOn: $model.cameras)
                    Picker("Simulated shifts", selection: $model.iterations) {
                        ForEach(AppModel.iterationChoices, id: \.self) { Text($0.formatted()).tag($0) }
                    }
                }

                Section {
                    TextField("Web address", text: $model.webURL)
                    NavigationLink("Open in the app") {
                        WebView(address: model.webURL).ignoresSafeArea(edges: .bottom)
                            .navigationTitle("Web demo").navigationBarTitleDisplayMode(.inline)
                    }
                } header: {
                    Text("Web demo")
                }

                Section("About") {
                    LabeledContent("Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")
                    Text("Hackathon prototype. Reports and the alert feed are sample content; answers come from the twin's simulation engine.")
                        .font(.footnote).foregroundStyle(.secondary)
                    Text("Twin animations: see web/twin-animation/CREDITS.md.").font(.footnote).foregroundStyle(.secondary)
                }
            }
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .navigationTitle("Settings")
        }
    }
}
