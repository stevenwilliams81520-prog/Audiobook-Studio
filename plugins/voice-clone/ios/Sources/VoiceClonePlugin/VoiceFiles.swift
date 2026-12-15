import Foundation
import AudioCommon

/// Saved voices: Documents/Voices/<Name> (<Label>).wav plus a .json beside it with the
/// transcript, language and whether it's a native speaker's clip. Shows in the Files app.
/// Rules from Voice Cloner: never overwrite (a number is added to the name), the
/// "(Label)" part is fixed, and brackets typed into names are removed.
final class VoiceFiles {
    static let sampleRate = 24000

    struct Info: Codable {
        var transcript: String?
        var language: String
        var native: Bool?
        var label: String?
    }

    let dir: URL

    init() {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        dir = docs.appendingPathComponent("Voices", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    func url(_ id: String) -> URL { dir.appendingPathComponent(id + ".wav") }
    private func infoURL(_ id: String) -> URL { dir.appendingPathComponent(id + ".json") }

    func info(_ id: String) -> Info? {
        (try? Data(contentsOf: infoURL(id))).flatMap { try? JSONDecoder().decode(Info.self, from: $0) }
    }

    func exists(_ id: String) -> Bool { FileManager.default.fileExists(atPath: url(id).path) }

    /// Splits "Name (Label)" into ("Name", "Label"). No brackets → (whole, nil).
    static func split(_ stem: String) -> (name: String, label: String?) {
        guard stem.hasSuffix(")"), let open = stem.lastIndex(of: "("), open > stem.startIndex else {
            return (stem, nil)
        }
        let name = stem[..<open].trimmingCharacters(in: .whitespaces)
        let label = String(stem[stem.index(after: open)..<stem.index(before: stem.endIndex)])
        return name.isEmpty ? (stem, nil) : (name, label)
    }

    static func cleanName(_ raw: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: " -_'"))
        let cleaned = String(raw.unicodeScalars.filter { allowed.contains($0) })
            .trimmingCharacters(in: .whitespaces)
        return cleaned.isEmpty ? "My voice" : cleaned
    }

    /// File names can't hold slashes, colons or brackets: "Basa (Cameroon)" → "Basa - Cameroon".
    static func cleanLabel(_ raw: String) -> String {
        let cleaned = raw
            .replacingOccurrences(of: " (", with: " - ")
            .components(separatedBy: CharacterSet(charactersIn: "()/\\:,;\"*?<>|")).joined()
            .trimmingCharacters(in: .whitespaces)
        return cleaned.isEmpty ? "Voice" : cleaned
    }

    /// "<name> (<label>)" that isn't taken yet: adds " 2", " 3"… to the name until it's free.
    func freeStem(name: String, label: String, ignoring: String? = nil) -> String {
        var n = 1
        while true {
            let base = n == 1 ? name : "\(name) \(n)"
            let stem = "\(base) (\(label))"
            if stem == ignoring || !exists(stem) { return stem }
            n += 1
        }
    }

    func list() -> [[String: Any]] {
        let files = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files
            .filter { $0.pathExtension.lowercased() == "wav" }
            .map { u -> [String: Any] in
                let id = u.deletingPathExtension().lastPathComponent
                let i = info(id)
                let parts = Self.split(id)
                let bytes = (try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                var d: [String: Any] = [
                    "id": id,
                    "name": parts.name,
                    "label": parts.label ?? (i?.label ?? ""),
                    "language": i?.language ?? "en",
                    "native": i?.native ?? false,
                    "seconds": Double(max(0, bytes - 44)) / 2 / Double(Self.sampleRate)
                ]
                if let t = i?.transcript { d["transcript"] = t }
                return d
            }
            .sorted { ($0["id"] as? String ?? "").localizedCaseInsensitiveCompare($1["id"] as? String ?? "") == .orderedAscending }
    }

    /// Saves already-prepared 24 kHz mono samples as a NEW voice. Returns its id.
    func save(samples: [Float], name: String, label: String, language: String, transcript: String?, native: Bool) throws -> String {
        let stem = freeStem(name: Self.cleanName(name), label: Self.cleanLabel(label))
        try WAVWriter.write(samples: samples, sampleRate: Self.sampleRate, to: url(stem))
        let t = transcript?.trimmingCharacters(in: .whitespacesAndNewlines)
        let i = Info(transcript: (t?.isEmpty ?? true) ? nil : t, language: language,
                     native: native ? true : nil, label: Self.cleanLabel(label))
        try JSONEncoder().encode(i).write(to: infoURL(stem))
        return stem
    }

    /// Renames the editable part; the "(Label)" stays. Returns the new id.
    func rename(_ id: String, to newName: String) throws -> String {
        let label = Self.split(id).label ?? info(id)?.label ?? "Voice"
        let target = freeStem(name: Self.cleanName(newName), label: label, ignoring: id)
        guard target != id else { return id }
        let fm = FileManager.default
        try fm.moveItem(at: url(id), to: url(target))
        if fm.fileExists(atPath: infoURL(id).path) { try fm.moveItem(at: infoURL(id), to: infoURL(target)) }
        return target
    }

    func delete(_ id: String) {
        try? FileManager.default.removeItem(at: url(id))
        try? FileManager.default.removeItem(at: infoURL(id))
    }
}
