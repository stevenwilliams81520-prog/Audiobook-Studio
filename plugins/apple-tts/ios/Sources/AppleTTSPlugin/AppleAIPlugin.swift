import Foundation
import UIKit
import Vision
import Speech
import AVFoundation
import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif
#if canImport(ImagePlayground)
import ImagePlayground
#endif

/// Apple's on-device AI for Audiobook Studio. Everything runs on the iPhone.
/// JS: AppleAI.status()                                   -> { llm, llmReason, vision, speech, images }
///     AppleAI.recognizeText({ image })                    -> { width, height, lines: [{ text, conf, box, words: [{ text, box }] }] }   (Live Text / Vision)
///     AppleAI.attributeQuotes({ passage, characters })    -> { quotes: [{ id, speaker }] }        (who says each [Qn] quotation)
///     AppleAI.characterGenders({ names, passage })        -> { characters: [{ name, gender }] }
///     AppleAI.speechFixes({ text })                       -> { fixes: [{ original, spoken }] }    (abbreviations, numbers, scan errors)
///     AppleAI.suggest({ kind, text })                     -> { text }                             (chapterTitle | description)
///     AppleAI.wordTimes({ pcm16, sampleRate, locale })    -> { words: [{ word, start, dur }] }    (speech recognition)
///     AppleAI.createCover({ prompt })                     -> { jpeg }                             (Image Playground)
@objc(AppleAIPlugin)
public class AppleAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleAIPlugin"
    public let jsName = "AppleAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognizeText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "attributeQuotes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "characterGenders", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speechFixes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "suggest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "wordTimes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "createCover", returnType: CAPPluginReturnPromise)
    ]

    private var recognitionTasks: [SFSpeechRecognitionTask] = []
    private var recognizers: [SFSpeechRecognizer] = []

    // MARK: - What this iPhone can do

    @objc func status(_ call: CAPPluginCall) {
        var llm = false
        var reason = "needs iOS 26"
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available:
                llm = true
                reason = ""
            case .unavailable(let why):
                reason = String(describing: why)
            @unknown default:
                reason = "unavailable"
            }
        }
        #endif
        let speech = SFSpeechRecognizer(locale: Locale(identifier: "en-GB"))?.supportsOnDeviceRecognition ?? false
        let llmNow = llm, reasonNow = reason
        Task { @MainActor in
            var images = false
            #if canImport(ImagePlayground)
            if #available(iOS 18.4, *) { images = ImagePlaygroundViewController.isAvailable }
            #endif
            call.resolve(["llm": llmNow, "llmReason": reasonNow, "vision": true, "speech": speech, "images": images])
        }
    }

    // MARK: - Live Text (Vision) page reading

    @objc func recognizeText(_ call: CAPPluginCall) {
        guard let b64 = call.getString("image"), let data = Data(base64Encoded: b64),
              let image = UIImage(data: data), let cg = image.cgImage else {
            call.reject("Couldn\u{2019}t read the picture.")
            return
        }
        let W = Double(cg.width), H = Double(cg.height)
        func box(_ r: CGRect) -> [String: Double] {
            return ["x0": Double(r.minX) * W, "y0": (1 - Double(r.maxY)) * H, "x1": Double(r.maxX) * W, "y1": (1 - Double(r.minY)) * H]
        }
        let request = VNRecognizeTextRequest { req, error in
            if let error = error { call.reject(error.localizedDescription); return }
            let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
            var lines: [[String: Any]] = []
            for o in observations {
                guard let cand = o.topCandidates(1).first else { continue }
                let s = cand.string
                var words: [[String: Any]] = []
                var i = s.startIndex
                while i < s.endIndex {
                    while i < s.endIndex && s[i].isWhitespace { i = s.index(after: i) }
                    if i >= s.endIndex { break }
                    var j = i
                    while j < s.endIndex && !s[j].isWhitespace { j = s.index(after: j) }
                    let range = i..<j
                    if let rect = (try? cand.boundingBox(for: range))?.boundingBox {
                        words.append(["text": String(s[range]), "box": box(rect)])
                    }
                    i = j
                }
                lines.append(["text": s, "conf": Double(cand.confidence), "box": box(o.boundingBox), "words": words])
            }
            call.resolve(["width": W, "height": H, "lines": lines])
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.recognitionLanguages = ["en-GB", "en-US"]
        if #available(iOS 16.0, *) { request.automaticallyDetectsLanguage = true }
        DispatchQueue.global(qos: .userInitiated).async {
            do { try VNImageRequestHandler(cgImage: cg, options: [:]).perform([request]) }
            catch { call.reject(error.localizedDescription) }
        }
    }

    // MARK: - Apple Intelligence (Foundation Models)

    @objc func attributeQuotes(_ call: CAPPluginCall) {
        let passage = call.getString("passage") ?? ""
        let names = call.getArray("characters", String.self) ?? []
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let session = LanguageModelSession(instructions: """
                    You help turn novels into audiobooks. In the passage, every quotation is labelled like [Q3].
                    For every label, decide which character speaks those words, using speech tags such as "Tom said",
                    who is being addressed, and the order people take turns. Give each character's name as the book writes it.
                    If you cannot tell who speaks, answer Narrator. Answer for every label.
                    """)
                    let known = names.isEmpty ? "none yet" : names.joined(separator: ", ")
                    let r = try await session.respond(to: "Characters known so far: \(known)\n\nPassage:\n\(passage)", generating: QuoteSpeakers.self)
                    let quotes: [[String: Any]] = r.content.quotes.map { q in ["id": q.id, "speaker": q.speaker] }
                    call.resolve(["quotes": quotes])
                } catch {
                    call.reject(Self.describe(error))
                }
            }
            return
        }
        #endif
        call.reject("Apple Intelligence needs iOS 26.")
    }

    @objc func characterGenders(_ call: CAPPluginCall) {
        let names = call.getArray("names", String.self) ?? []
        let passage = call.getString("passage") ?? ""
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let session = LanguageModelSession(instructions: "You help cast voices for an audiobook. For each character name, say whether the character is male or female, using the passage. Answer unknown if the passage does not make it clear.")
                    let r = try await session.respond(to: "Characters: \(names.joined(separator: ", "))\n\nPassage:\n\(passage)", generating: CharacterList.self)
                    let list: [[String: Any]] = r.content.characters.map { c in ["name": c.name, "gender": c.gender] }
                    call.resolve(["characters": list])
                } catch {
                    call.reject(Self.describe(error))
                }
            }
            return
        }
        #endif
        call.reject("Apple Intelligence needs iOS 26.")
    }

    @objc func speechFixes(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let session = LanguageModelSession(instructions: """
                    You prepare book text for a text-to-speech voice. Find the words a speech voice would read badly:
                    abbreviations (Dr., St., Mr., Mrs., etc.), numbers, years, dates, times, money, measurements, symbols,
                    Roman numerals, and obvious scanning mistakes such as "tumed" for "turned". For each one give the exact
                    text as it appears and how it should be spoken in British English, written out in words.
                    Do not change anything else. If nothing needs fixing, return an empty list.
                    """)
                    let r = try await session.respond(to: text, generating: FixList.self)
                    let list: [[String: Any]] = r.content.fixes.map { f in ["original": f.original, "spoken": f.spoken] }
                    call.resolve(["fixes": list])
                } catch {
                    call.reject(Self.describe(error))
                }
            }
            return
        }
        #endif
        call.reject("Apple Intelligence needs iOS 26.")
    }

    @objc func suggest(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "chapterTitle"
        let text = call.getString("text") ?? ""
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let ask: String
                    if kind == "description" {
                        ask = "Write a short, appealing audiobook description of two or three sentences for the book that begins with this text. Do not give away the ending. Reply with the description only."
                    } else {
                        ask = "Suggest a short chapter title of at most six words for this chapter. Reply with the title only, without quotation marks."
                    }
                    let session = LanguageModelSession(instructions: "You help publish audiobooks. Write in British English.")
                    let r = try await session.respond(to: "\(ask)\n\nText:\n\(text)")
                    call.resolve(["text": r.content.trimmingCharacters(in: .whitespacesAndNewlines)])
                } catch {
                    call.reject(Self.describe(error))
                }
            }
            return
        }
        #endif
        call.reject("Apple Intelligence needs iOS 26.")
    }

    static func describe(_ error: Error) -> String {
        let s = String(describing: error)
        if s.contains("exceededContextWindowSize") { return "That passage is too long for Apple Intelligence. Try a shorter chapter." }
        if s.contains("guardrailViolation") { return "Apple Intelligence declined to process this passage." }
        if s.contains("unsupportedLanguageOrLocale") { return "Apple Intelligence doesn\u{2019}t support this language yet." }
        if s.contains("assetsUnavailable") || s.contains("modelNotReady") { return "Apple Intelligence is still getting ready. Try again in a few minutes." }
        return error.localizedDescription
    }

    // MARK: - Exact word timing (speech recognition of the finished audio)

    @objc func wordTimes(_ call: CAPPluginCall) {
        guard let b64 = call.getString("pcm16"), let data = Data(base64Encoded: b64), data.count >= 2 else {
            call.reject("No audio to time.")
            return
        }
        let sampleRate = call.getDouble("sampleRate") ?? 24000
        let locale = Locale(identifier: call.getString("locale") ?? "en-GB")
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else {
                call.reject("Speech recognition is turned off for Audiobook Studio. Turn it on in Settings \u{203A} Audiobook Studio.")
                return
            }
            DispatchQueue.main.async {
                guard let rec = SFSpeechRecognizer(locale: locale) ?? SFSpeechRecognizer(), rec.isAvailable else {
                    call.reject("Speech recognition isn\u{2019}t available right now.")
                    return
                }
                let req = SFSpeechAudioBufferRecognitionRequest()
                req.shouldReportPartialResults = false
                if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
                if #available(iOS 16.0, *) { req.addsPunctuation = false }
                guard let fmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false) else {
                    call.reject("Audio format not supported.")
                    return
                }
                let n = data.count / 2
                guard let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(n)), let out = buf.floatChannelData?[0] else {
                    call.reject("Not enough memory for this clip.")
                    return
                }
                buf.frameLength = AVAudioFrameCount(n)
                data.withUnsafeBytes { raw in
                    for i in 0..<n {
                        let v = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: i * 2, as: Int16.self))
                        out[i] = Float(v) / 32768.0
                    }
                }
                req.append(buf)
                req.endAudio()
                var finished = false
                self.recognizers.append(rec)
                let task = rec.recognitionTask(with: req) { [weak self] result, error in
                    if finished { return }
                    if let r = result, r.isFinal {
                        finished = true
                        let words: [[String: Any]] = r.bestTranscription.segments.map { s in ["word": s.substring, "start": s.timestamp, "dur": s.duration] }
                        call.resolve(["words": words])
                    } else if let e = error {
                        finished = true
                        call.reject(e.localizedDescription)
                    }
                    if finished {
                        DispatchQueue.main.async {
                            self?.recognitionTasks.removeAll { $0.state == .completed || $0.state == .canceling }
                            self?.recognizers.removeAll { $0 === rec }
                        }
                    }
                }
                self.recognitionTasks.append(task)
            }
        }
    }

    // MARK: - Image Playground cover

    @objc func createCover(_ call: CAPPluginCall) {
        let prompt = call.getString("prompt") ?? ""
        #if canImport(ImagePlayground)
        if #available(iOS 18.4, *) {
            Task { @MainActor in
                do {
                    let creator = try await ImageCreator()
                    let styles = creator.availableStyles
                    let style: ImagePlaygroundStyle = styles.contains(.illustration) ? .illustration : (styles.first ?? .illustration)
                    for try await created in creator.images(for: [.text(prompt)], style: style, limit: 1) {
                        let ui = UIImage(cgImage: created.cgImage)
                        if let jpeg = ui.jpegData(compressionQuality: 0.9) {
                            call.resolve(["jpeg": jpeg.base64EncodedString()])
                            return
                        }
                    }
                    call.reject("No picture was made. Try again.")
                } catch {
                    call.reject("Image Playground couldn\u{2019}t make a cover: \(error.localizedDescription)")
                }
            }
            return
        }
        #endif
        call.reject("Image Playground needs iOS 18.4 or later on an iPhone with Apple Intelligence.")
    }
}

#if canImport(FoundationModels)
@available(iOS 26.0, *)
@Generable
struct QuoteSpeaker {
    @Guide(description: "The number of the quotation label, for example 3 for [Q3]")
    var id: Int
    @Guide(description: "The name of the character who speaks it, or Narrator if unclear")
    var speaker: String
}

@available(iOS 26.0, *)
@Generable
struct QuoteSpeakers {
    @Guide(description: "One entry for every quotation label in the passage")
    var quotes: [QuoteSpeaker]
}

@available(iOS 26.0, *)
@Generable
struct CharacterInfo {
    var name: String
    @Guide(description: "male, female or unknown")
    var gender: String
}

@available(iOS 26.0, *)
@Generable
struct CharacterList {
    var characters: [CharacterInfo]
}

@available(iOS 26.0, *)
@Generable
struct SpeechFix {
    @Guide(description: "The exact text as it appears in the passage")
    var original: String
    @Guide(description: "How it should be read aloud, written in words")
    var spoken: String
}

@available(iOS 26.0, *)
@Generable
struct FixList {
    var fixes: [SpeechFix]
}
#endif
