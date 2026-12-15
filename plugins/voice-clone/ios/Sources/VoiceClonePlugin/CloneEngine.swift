import Foundation
import AudioCommon
import ChatterboxTTS
import OmniVoiceTTS

/// The two on-device voice cloning models (from Voice Cloner). Only one is kept in memory at a time.
enum CloneModel: String {
    case omnivoice
    case chatterbox

    var title: String { self == .omnivoice ? "OmniVoice" : "Chatterbox" }
}

enum CloneError: LocalizedError {
    case notReady, noText, voiceTooLong, noTranscript, busy
    var errorDescription: String? {
        switch self {
        case .voiceTooLong:
            return "This voice clip is too long. OmniVoice copies voices best from about 10 seconds, so record the statement again."
        case .noTranscript:
            return "OmniVoice needs to know what the voice recording says. Record the statement again, or import the clip and type what it says."
        case .notReady: return "The voice model isn\u{2019}t loaded yet."
        case .noText: return "There\u{2019}s no text to speak."
        case .busy: return "The voice model is busy. Wait for it to finish."
        }
    }
}

/// Lets the (non-Sendable) models be used from background tasks. The plugin runs one job at a time.
final class CloneEngine: @unchecked Sendable {
    private(set) var loaded: CloneModel?
    private var chatterbox: ChatterboxTTSModel?
    private var omnivoice: OmniVoiceTTSModel?

    /// iPhones with 8 GB+ (15 Pro and newer) are needed for these models.
    let deviceMemoryGB = Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824

    struct Settings {
        var language = "en"
        // Chatterbox
        var expressiveness: Float = 0.5
        var pacing: Float = 0.5
        var variation: Float = 0.8
        // OmniVoice: more steps = slightly better, slower
        var qualitySteps = 16
    }

    func unload() {
        chatterbox = nil
        omnivoice = nil
        loaded = nil
    }

    func load(_ model: CloneModel, progress: @escaping (Double, String) -> Void) async throws {
        if loaded == model { return }
        unload()                       // free the other model's memory first
        switch model {
        case .chatterbox:
            chatterbox = try await ChatterboxTTSModel.fromPretrained(progressHandler: progress)
        case .omnivoice:
            omnivoice = try await OmniVoiceTTSModel.fromPretrained(progressHandler: progress)
        }
        loaded = model
    }

    /// Speaks `text` cloning the reference clip. Returns 24 kHz mono samples.
    func generate(model: CloneModel, text: String, refURL: URL, refText: String?, settings: Settings,
                  progress: @escaping (Double, String) -> Void,
                  part: @escaping (Int, Int) -> Void) async throws -> [Float] {
        try await load(model, progress: progress)
        if model == .omnivoice && (refText ?? "").isEmpty { throw CloneError.noTranscript }
        let chunks = Self.splitIntoChunks(text)
        guard !chunks.isEmpty else { throw CloneError.noText }
        let reference = try AudioFileLoader.load(url: refURL, targetSampleRate: 24000)
        let gap = [Float](repeating: 0, count: 24000 * 18 / 100)   // 0.18 s between parts
        var audio: [Float] = []
        for (i, chunk) in chunks.enumerated() {
            part(i + 1, chunks.count)
            let piece: [Float]
            if let m = chatterbox, model == .chatterbox {
                piece = try m.clone(
                    referenceSamples: reference,
                    sampleRate: 24000,
                    text: chunk,
                    languageId: settings.language,
                    exaggeration: settings.expressiveness,
                    temperature: settings.variation,
                    cfgWeight: settings.pacing)
            } else if let m = omnivoice, model == .omnivoice {
                piece = try m.generate(
                    text: chunk,
                    referenceAudio: refURL,
                    referenceText: refText,
                    language: settings.language,
                    numSteps: settings.qualitySteps)
            } else {
                throw CloneError.notReady
            }
            if !audio.isEmpty { audio += gap }
            audio += piece
        }
        return audio
    }

    /// Native-accent mode, for languages you don't speak:
    ///  1. OmniVoice speaks the text cloning a NATIVE speaker's clip (correct pronunciation).
    ///  2. Chatterbox's voice converter swaps that voice for yours.
    /// The two models are loaded one after the other, so only one is in memory at a time.
    func generateNative(text: String, myRefURL: URL, nativeRefURL: URL, nativeText: String?, settings: Settings,
                        progress: @escaping (Double, String) -> Void,
                        part: @escaping (Int, Int, Int) -> Void) async throws -> [Float] {
        guard let nativeText, !nativeText.isEmpty else { throw CloneError.noTranscript }
        let chunks = Self.splitIntoChunks(text)
        guard !chunks.isEmpty else { throw CloneError.noText }

        // Step 1: native pronunciation with OmniVoice
        try await load(.omnivoice, progress: progress)
        guard let omni = omnivoice else { throw CloneError.notReady }
        var parts: [[Float]] = []
        for (i, chunk) in chunks.enumerated() {
            part(1, i + 1, chunks.count)
            parts.append(try omni.generate(text: chunk, referenceAudio: nativeRefURL, referenceText: nativeText,
                                           language: settings.language, numSteps: settings.qualitySteps))
        }

        // Step 2: convert each part into your voice with Chatterbox (unloads OmniVoice first)
        try await load(.chatterbox, progress: progress)
        guard let cb = chatterbox else { throw CloneError.notReady }
        let myRef = try AudioFileLoader.load(url: myRefURL, targetSampleRate: 24000)
        let gap = [Float](repeating: 0, count: 24000 * 18 / 100)
        var audio: [Float] = []
        for (i, p) in parts.enumerated() {
            part(2, i + 1, parts.count)
            let converted = Self.convertVoice(model: cb, source24k: p, targetRef24k: myRef)
            if !audio.isEmpty { audio += gap }
            audio += converted
        }
        return audio
    }

    /// Chatterbox voice conversion (mirrors chatterbox/vc.py): tokenise the source
    /// speech, then re-synthesise those tokens with the target speaker's voice.
    static func convertVoice(model m: ChatterboxTTSModel, source24k: [Float], targetRef24k: [Float]) -> [Float] {
        let ref24k = Array(targetRef24k.prefix(ChatterboxTTSModel.decCondLen))
        let ref16k = AudioFileLoader.resample(ref24k, from: ChatterboxS3Gen.sampleRate,
                                              to: ChatterboxS3Gen.tokenSampleRate, quality: .mastering)
        let ref = m.s3gen.embedRef(refWav24k: ref24k, refWav16k: ref16k)
        let src16k = AudioFileLoader.resample(source24k, from: ChatterboxS3Gen.sampleRate,
                                              to: ChatterboxS3Gen.tokenSampleRate, quality: .mastering)
        let tokens = m.s3gen.tokenizer.encode(src16k)
        return m.s3gen.synthesize(speechTokens: tokens, ref: ref)
    }

    /// Splits long text into sentence groups (≤ ~250 characters) so each part stays stable.
    static func splitIntoChunks(_ text: String, maxChars: Int = 250) -> [String] {
        let clean = text.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        var sentences: [String] = []
        clean.enumerateSubstrings(in: clean.startIndex..., options: .bySentences) { sub, _, _, _ in
            if let s = sub?.trimmingCharacters(in: .whitespaces), !s.isEmpty { sentences.append(s) }
        }
        if sentences.isEmpty && !clean.isEmpty { sentences = [clean] }

        var chunks: [String] = []
        var current = ""
        for var s in sentences {
            while s.count > maxChars {   // one very long sentence: break at a comma or space
                let head = String(s.prefix(maxChars))
                let cut = head.lastIndex(of: ",") ?? head.lastIndex(of: " ") ?? head.endIndex
                let piece = String(head[..<cut]) + (cut < head.endIndex && head[cut] == "," ? "," : "")
                if !current.isEmpty { chunks.append(current); current = "" }
                chunks.append(piece.trimmingCharacters(in: .whitespaces))
                s = String(s.dropFirst(piece.count)).trimmingCharacters(in: CharacterSet(charactersIn: " ,"))
            }
            if current.isEmpty {
                current = s
            } else if current.count + 1 + s.count <= maxChars {
                current += " " + s
            } else {
                chunks.append(current)
                current = s
            }
        }
        if !current.isEmpty { chunks.append(current) }
        return chunks
    }
}
