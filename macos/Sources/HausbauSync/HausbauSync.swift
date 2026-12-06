import AppKit
import ServiceManagement
import SwiftUI

@MainActor
final class SyncModel: ObservableObject {
    @Published var address = UserDefaults.standard.string(forKey: "archive.address") ?? ""
    @Published var code = ""
    @Published var status = "Warte auf Einrichtung."
    @Published var progress: Double = 0
    @Published var busy = false
    @Published var connected = ArchiveAccess.token() != nil
    @Published var history = UserDefaults.standard.stringArray(forKey: "archive.history") ?? []
    @Published var lastSuccess = UserDefaults.standard.object(forKey: "archive.lastSuccess") as? Date
    @Published var folder: URL?
    @Published var loginStatus = SMAppService.mainApp.status

    private let network = ArchiveTransport()
    private var timer: Timer?

    init() {
        if let bookmark = UserDefaults.standard.data(forKey: "archive.folder") {
            var isStale = false
            folder = (try? URL(resolvingBookmarkData: bookmark, options: [.withSecurityScope], relativeTo: nil, bookmarkDataIsStale: &isStale))
                ?? (try? URL(resolvingBookmarkData: bookmark, options: [.withoutUI], relativeTo: nil, bookmarkDataIsStale: &isStale))
            if isStale { folder = nil }
        }
        timer = Timer.scheduledTimer(withTimeInterval: 90, repeats: true) { [weak self] _ in
            Task { @MainActor in await self?.sync() }
        }
        Task { await sync() }
    }

    func pair() {
        guard !busy, let origin = ArchiveAccess.origin(address),
              code.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else {
            status = "Gib die HTTPS-Adresse und den Verbindungscode ein."
            return
        }
        guard ArchiveAccess.storeToken(code) else {
            status = "Der Schlüsselbund konnte den Zugang nicht speichern."
            return
        }
        address = origin.absoluteString
        UserDefaults.standard.set(address, forKey: "archive.address")
        connected = true
        code = ""
        Task { await sync() }
    }

    func disconnect() {
        guard !busy else { return }
        ArchiveAccess.remove()
        connected = false
        status = "Lokal getrennt. Widerrufe den Zugang auch in der Web-App."
    }

    func chooseFolder() {
        let chooser = NSOpenPanel()
        chooser.canChooseFiles = false
        chooser.canChooseDirectories = true
        chooser.canCreateDirectories = true
        chooser.prompt = "Archivordner wählen"
        chooser.message = "Wähle einen Ordner unter iCloud Drive. Darin entsteht der Ordner Unser Hausbau."
        guard chooser.runModal() == .OK, let chosen = chooser.url else { return }
        do {
            let bookmark = try (try? chosen.bookmarkData(options: [.withSecurityScope], includingResourceValuesForKeys: nil, relativeTo: nil))
                ?? chosen.bookmarkData(options: [.minimalBookmark], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(bookmark, forKey: "archive.folder")
            folder = chosen
            Task { await sync() }
        } catch { status = "Der Ordnerzugriff konnte nicht gespeichert werden." }
    }

    func setLogin(_ enabled: Bool) {
        do {
            if enabled { try SMAppService.mainApp.register() }
            else { try SMAppService.mainApp.unregister() }
            loginStatus = SMAppService.mainApp.status
            if loginStatus == .requiresApproval { status = "Erlaube den Start in den Systemeinstellungen unter Anmeldeobjekte." }
        } catch { status = "Das Anmeldeobjekt konnte nicht geändert werden." }
    }

    private func record(_ label: String) {
        history.insert("\(Date.now.formatted(date: .numeric, time: .shortened)) · \(label)", at: 0)
        history = Array(history.prefix(25))
        UserDefaults.standard.set(history, forKey: "archive.history")
    }

    func sync() async {
        guard !busy, let root = folder, let token = ArchiveAccess.token(),
              let origin = ArchiveAccess.origin(UserDefaults.standard.string(forKey: "archive.address") ?? "") else { return }
        busy = true
        defer { busy = false; progress = 0 }
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }

        do {
            while !Task.isCancelled {
                let (data, http) = try await network.request(origin, "arbeit", token: token)
                if http == 204 {
                    try await refreshCloudStatus(origin: origin, token: token, root: root)
                    status = "Keine Übertragungen ausstehend."
                    return
                }
                if http == 401 { status = "Zugang ungültig oder widerrufen. Bitte erneut verbinden."; return }
                guard http == 200 else { throw TransferFailure.download }
                let job = try JSONDecoder().decode(ArchiveJob.self, from: data)
                status = "Übertrage und prüfe eine Datei …"
                let result = await transfer(job, root: root)
                let (_, acknowledgement) = try await network.request(origin, "ergebnis", token: token, body: JSONEncoder().encode(result))
                guard acknowledgement == 204 else { throw TransferFailure.download }
                if let error = result.error {
                    status = [
                        "download": "Übertragung unterbrochen. Der Client versucht es erneut.",
                        "checksum": "Die Prüfsumme stimmt nicht überein. Das Original bleibt online.",
                        "disk": "Der Archivordner ist nicht beschreibbar oder der Speicher ist knapp.",
                        "conflict": "Am Archivpfad liegt bereits eine andere Datei."
                    ][error] ?? "Archivierung fehlgeschlagen."
                    record(status)
                    return
                }
                lastSuccess = Date()
                UserDefaults.standard.set(lastSuccess, forKey: "archive.lastSuccess")
                record("Kopie geprüft · " + (job.path as NSString).lastPathComponent)
            }
        } catch {
            status = "Web-App oder Speicher gerade nicht erreichbar. Erneuter Versuch folgt."
        }
    }

    private func refreshCloudStatus(origin: URL, token: String, root: URL) async throws {
        let (body, statusCode) = try await network.request(origin, "cloud", token: token, method: "GET")
        // A preview on an earlier revision can still accept transfers.
        if statusCode == 404 || statusCode == 405 { return }
        guard statusCode == 200 else { throw TransferFailure.download }
        let targets = try JSONDecoder().decode([ArchiveCloudTarget].self, from: body)
        guard !targets.isEmpty else { return }
        let updates = targets.map { item -> ArchiveCloudUpdate in
            guard let target = try? ArchiveFiles.target(in: root, path: item.path) else {
                return ArchiveCloudUpdate(id: item.id, cloud: "error")
            }
            return ArchiveCloudUpdate(id: item.id, cloud: ArchiveFiles.cloudIndicator(target))
        }
        let requestBody = try JSONEncoder().encode(ArchiveCloudReport(updates: updates))
        let (_, reply) = try await network.request(origin, "cloud", token: token, body: requestBody)
        guard reply == 204 else { throw TransferFailure.download }
    }

    private func transfer(_ job: ArchiveJob, root: URL) async -> ArchiveResult {
        var partial: URL?
        var failure: TransferFailure?
        var indicator: String?
        do {
            let files = FileManager.default
            let destination = try ArchiveFiles.target(in: root, path: job.path)
            if files.fileExists(atPath: destination.path) {
                guard try ArchiveFiles.matches(destination, job: job) else { throw TransferFailure.conflict }
            } else {
                let support = try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                    .appending(path: "HausbauSync/Teildateien", directoryHint: .isDirectory)
                try files.createDirectory(at: support, withIntermediateDirectories: true)
                let staged = support.appending(path: job.id.uuidString + ".part")
                partial = staged
                do {
                    try await network.download(job, to: staged) { [weak self] value in
                        Task { @MainActor in self?.progress = value }
                    }
                } catch let problem as TransferFailure { throw problem }
                catch let error as URLError { throw error }
                catch { throw TransferFailure.disk }
                guard try ArchiveFiles.matches(staged, job: job) else { throw TransferFailure.checksum }
                try files.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
                let temporary = destination.deletingLastPathComponent().appending(path: ".hausbau-" + UUID().uuidString)
                defer { try? files.removeItem(at: temporary) }
                try files.copyItem(at: staged, to: temporary)
                guard try ArchiveFiles.matches(temporary, job: job) else { throw TransferFailure.checksum }
                // moveItem refuses to replace a file that arrived while this job was running.
                try files.moveItem(at: temporary, to: destination)
                try? files.removeItem(at: staged)
            }
            indicator = ArchiveFiles.cloudIndicator(destination)
        } catch let problem as TransferFailure {
            if problem == .checksum, let partial { try? FileManager.default.removeItem(at: partial) }
            failure = problem
        } catch is URLError { failure = .download }
        catch { failure = .disk }
        return ArchiveResult(id: job.id, lease: job.lease, sha256: failure == nil ? job.sha256 : nil,
                             cloud: indicator, error: failure?.rawValue)
    }
}

@main
struct HausbauSync: App {
    @StateObject private var model = SyncModel()

    var body: some Scene {
        MenuBarExtra("Casa del Holei Sync", systemImage: "house.and.flag") {
            VStack(alignment: .leading, spacing: 12) {
                Text("Casa del Holei Sync").font(.title2)
                if !model.connected {
                    TextField("HTTPS-Adresse der Web-App", text: $model.address)
                    SecureField("Verbindungscode", text: $model.code)
                    Button("Verbinden") { model.pair() }
                } else {
                    Text(model.address).font(.caption)
                    Button("Verbindung auf diesem Mac trennen") { model.disconnect() }.disabled(model.busy)
                }
                Button("iCloud-Drive-Ordner auswählen") { model.chooseFolder() }.disabled(model.busy)
                if let folder = model.folder {
                    Text(folder.path).font(.caption).lineLimit(2)
                    Button("Im Finder öffnen") { NSWorkspace.shared.open(folder) }
                }
                Toggle("Nach Anmeldung starten", isOn: Binding(
                    get: { model.loginStatus == .enabled },
                    set: { model.setLogin($0) }
                ))
                Divider()
                Text(model.status)
                if model.busy { ProgressView(value: model.progress).accessibilityLabel("Übertragungsfortschritt") }
                if let last = model.lastSuccess {
                    Text("Letzte geprüfte Kopie").font(.caption)
                    Text(last.formatted(date: .numeric, time: .shortened))
                }
                Button("Jetzt synchronisieren") { Task { await model.sync() } }
                    .disabled(model.busy || !model.connected || model.folder == nil)
                if !model.history.isEmpty {
                    DisclosureGroup("Letzte Übertragungen") {
                        ScrollView {
                            VStack(alignment: .leading) {
                                ForEach(Array(model.history.enumerated()), id: \.offset) { _, entry in
                                    Text(entry).font(.caption).frame(maxWidth: .infinity, alignment: .leading)
                                }
                            }
                        }.frame(maxHeight: 140)
                    }
                }
                Divider()
                Button("Beenden") { NSApp.terminate(nil) }.disabled(model.busy)
            }.padding(16).frame(width: 350)
        }.menuBarExtraStyle(.window)
    }
}
