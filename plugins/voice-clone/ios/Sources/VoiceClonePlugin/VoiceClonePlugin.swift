import Foundation
import AVFoundation
import Capacitor
import AudioCommon

/// On-device voice cloning for Audiobook Studio (brought across from Voice Cloner).
/// JS: VoiceClone.status()                    -> { deviceMemoryGB, loaded, busy, recording }
///     VoiceClone.load({ model })             -> {}         ("progress" events: { progress, message })
///     VoiceClone.unload()
///     VoiceClone.listVoices()                -> { voices: [{ id, name, label, language, transcript?, native, seconds }] }
///     VoiceClone.saveVoice({ pcm16, name, label, language, transcript, native }) -> { id }   (24 kHz mono, already trimmed)
///     VoiceClone.renameVoice({ id, name })   -> { id }
///     VoiceClone.deleteVoice({ id })
///     VoiceClone.voiceAudio({ id })          -> { sampleRate, pcm16 }
///     VoiceClone.startRecording()            ("level" events: { level, elapsed })
///     VoiceClone.stopRecording()             -> { sampleRate, pcm16, seconds }
///     VoiceClone.synthesize({ model, text, voiceId, language, numSteps, exaggeration, cfgWeight, temperature })
///                                            -> { sampleRate: 24000, pcm16 }   ("progress" events: { step, part, parts })
///     VoiceClone.synthesizeNative({ text, voiceId, nativeId, language, numSteps }) -> same
@objc(VoiceClonePlugin)
public class VoiceClonePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VoiceClonePlugin"
    public let jsName = "VoiceClone"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listVoices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveVoice", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "renameVoice", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteVoice", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "voiceAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopRecording", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "synthesize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "synthesizeNative", returnType: CAPPluginReturnPromise)
    ]

    private let engine = CloneEngine()
    private let files = VoiceFiles()
    private let lock = NSLock()
    private var busy = false

    private var recorder: AVAudioRecorder?
    private var levelTimer: Timer?
    private let recordURL = FileManager.default.temporaryDirectory.appendingPathComponent("voiceclone-recording.wav")

    // MARK: - Helpers

    private func claim() -> Bool {
        lock.lock(); defer { lock.unlock() }
        if busy { return false }
        busy = true
        return true
    }

    private func release() {
        lock.lock(); busy = false; lock.unlock()
    }

    private func progressHandler() -> (Double, String) -> Void {
        return { [weak self] p, msg in
            self?.notifyListeners("progress", data: ["progress": p, "message": msg])
        }
    }

    static func encode(_ samples: [Float]) -> String {
        var data = Data(count: samples.count * 2)
        data.withUnsafeMutableBytes { raw in
            let out = raw.bindMemory(to: Int16.self)
            for (i, s) in samples.enumerated() {
                let v = max(-1, min(1, s))
                out[i] = Int16(littleEndian: Int16(v * 32767))
            }
        }
        return data.base64EncodedString()
    }

    static func decode(_ b64: String) -> [Float]? {
        guard let data = Data(base64Encoded: b64), data.count >= 2 else { return nil }
        let n = data.count / 2
        var out = [Float](repeating: 0, count: n)
        data.withUnsafeBytes { raw in
            for i in 0..<n {
                let v = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: i * 2, as: Int16.self))
                out[i] = Float(v) / 32768
            }
        }
        return out
    }

    private func settings(_ call: CAPPluginCall) -> CloneEngine.Settings {
        var s = CloneEngine.Settings()
        s.language = call.getString("language") ?? "en"
        if let n = call.getInt("numSteps") { s.qualitySteps = n }
        if let v = call.getDouble("exaggeration") { s.expressiveness = Float(v) }
        if let v = call.getDouble("cfgWeight") { s.pacing = Float(v) }
        if let v = call.getDouble("temperature") { s.variation = Float(v) }
        return s
    }

    // MARK: - Status and models

    @objc func status(_ call: CAPPluginCall) {
        lock.lock(); let b = busy; lock.unlock()
        call.resolve([
            "deviceMemoryGB": engine.deviceMemoryGB,
            "loaded": engine.loaded.map { $0.rawValue as Any } ?? NSNull(),
            "busy": b,
            "recording": recorder != nil
        ])
    }

    @objc func load(_ call: CAPPluginCall) {
        guard let model = CloneModel(rawValue: call.getString("model") ?? "omnivoice") else {
            call.reject("Unknown model"); return
        }
        guard claim() else { call.reject(CloneError.busy.localizedDescription); return }
        let progress = progressHandler()
        Task.detached { [engine] in
            do {
                try await engine.load(model, progress: progress)
                self.release()
                call.resolve(["loaded": model.rawValue])
            } catch {
                self.release()
                call.reject("Couldn\u{2019}t load \(model.title): \(error.localizedDescription)")
            }
        }
    }

    @objc func unload(_ call: CAPPluginCall) {
        guard claim() else { call.reject(CloneError.busy.localizedDescription); return }
        engine.unload()
        release()
        call.resolve()
    }

    // MARK: - Saved voices

    @objc func listVoices(_ call: CAPPluginCall) {
        call.resolve(["voices": files.list()])
    }

    @objc func saveVoice(_ call: CAPPluginCall) {
        guard let samples = Self.decode(call.getString("pcm16") ?? "") else { call.reject("No audio to save."); return }
        let seconds = Double(samples.count) / Double(VoiceFiles.sampleRate)
        if seconds < 3 { call.reject(String(format: "That clip is only %.1f seconds of speech. Read the whole statement (about 10 seconds).", seconds)); return }
        if seconds > 20.5 { call.reject(String(format: "That clip is %.0f seconds of speech. The voice models work best with 5–15 seconds.", seconds)); return }
        do {
            let id = try files.save(samples: samples,
                                    name: call.getString("name") ?? "My voice",
                                    label: call.getString("label") ?? "English",
                                    language: call.getString("language") ?? "en",
                                    transcript: call.getString("transcript"),
                                    native: call.getBool("native") ?? false)
            call.resolve(["id": id, "seconds": seconds])
        } catch {
            call.reject("Couldn\u{2019}t save the voice: \(error.localizedDescription)")
        }
    }

    @objc func renameVoice(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), files.exists(id) else { call.reject("That voice no longer exists."); return }
        do { call.resolve(["id": try files.rename(id, to: call.getString("name") ?? "")]) }
        catch { call.reject("Couldn\u{2019}t rename: \(error.localizedDescription)") }
    }

    @objc func deleteVoice(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("No voice given."); return }
        files.delete(id)
        call.resolve()
    }

    @objc func voiceAudio(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), files.exists(id) else { call.reject("That voice no longer exists."); return }
        do {
            let s = try AudioFileLoader.load(url: files.url(id), targetSampleRate: VoiceFiles.sampleRate)
            call.resolve(["sampleRate": VoiceFiles.sampleRate, "pcm16": Self.encode(s)])
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    // MARK: - Recording (native, so the web view never asks for the microphone)

    @objc func startRecording(_ call: CAPPluginCall) {
        AVAudioApplication.requestRecordPermission { granted in
            DispatchQueue.main.async {
                guard granted else {
                    call.reject("Microphone access is off. Turn it on in Settings › Audiobook Studio › Microphone.", "MIC_DENIED")
                    return
                }
                do {
                    self.stopTimer()
                    self.recorder?.stop()
                    let session = AVAudioSession.sharedInstance()
                    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
                    try session.setActive(true)
                    try? FileManager.default.removeItem(at: self.recordURL)
                    let settings: [String: Any] = [
                        AVFormatIDKey: kAudioFormatLinearPCM,
                        AVSampleRateKey: 44100,
                        AVNumberOfChannelsKey: 1,
                        AVLinearPCMBitDepthKey: 16,
                        AVLinearPCMIsFloatKey: false,
                        AVLinearPCMIsBigEndianKey: false
                    ]
                    let r = try AVAudioRecorder(url: self.recordURL, settings: settings)
                    r.isMeteringEnabled = true
                    guard r.record() else { call.reject("Couldn\u{2019}t start recording."); return }
                    self.recorder = r
                    self.levelTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
                        guard let self, let r = self.recorder else { return }
                        r.updateMeters()
                        let db = r.averagePower(forChannel: 0)          // -160...0
                        self.notifyListeners("level", data: ["level": max(0, min(1, (db + 55) / 55)), "elapsed": r.currentTime])
                    }
                    call.resolve()
                } catch {
                    call.reject("Couldn\u{2019}t start recording: \(error.localizedDescription)")
                }
            }
        }
    }

    private func stopTimer() {
        levelTimer?.invalidate()
        levelTimer = nil
    }

    @objc func stopRecording(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.stopTimer()
            guard let r = self.recorder else { call.reject("Not recording."); return }
            r.stop()
            self.recorder = nil
            try? AVAudioSession.sharedInstance().setCategory(.playback)
            do {
                let s = try AudioFileLoader.load(url: self.recordURL, targetSampleRate: VoiceFiles.sampleRate)
                try? FileManager.default.removeItem(at: self.recordURL)
                call.resolve(["sampleRate": VoiceFiles.sampleRate, "pcm16": Self.encode(s),
                              "seconds": Double(s.count) / Double(VoiceFiles.sampleRate)])
            } catch {
                call.reject("Couldn\u{2019}t read the recording: \(error.localizedDescription)")
            }
        }
    }

    // MARK: - Speaking with a cloned voice

    @objc func synthesize(_ call: CAPPluginCall) {
        guard let model = CloneModel(rawValue: call.getString("model") ?? "omnivoice") else { call.reject("Unknown model"); return }
        let text = call.getString("text") ?? ""
        guard let id = call.getString("voiceId"), files.exists(id) else { call.reject("That voice no longer exists."); return }
        guard claim() else { call.reject(CloneError.busy.localizedDescription); return }
        let refURL = files.url(id), refText = files.info(id)?.transcript, s = settings(call)
        let progress = progressHandler()
        Task.detached { [engine] in
            do {
                let audio = try await engine.generate(model: model, text: text, refURL: refURL, refText: refText, settings: s,
                                                      progress: progress) { [weak self] i, n in
                    self?.notifyListeners("progress", data: ["step": "speak", "part": i, "parts": n])
                }
                self.release()
                call.resolve(["sampleRate": 24000, "pcm16": Self.encode(audio)])
            } catch {
                self.release()
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func synthesizeNative(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        guard let id = call.getString("voiceId"), files.exists(id) else { call.reject("That voice no longer exists."); return }
        guard let nid = call.getString("nativeId"), files.exists(nid) else { call.reject("That speaker\u{2019}s clip no longer exists."); return }
        guard claim() else { call.reject(CloneError.busy.localizedDescription); return }
        let myURL = files.url(id), nativeURL = files.url(nid), nativeText = files.info(nid)?.transcript, s = settings(call)
        let progress = progressHandler()
        Task.detached { [engine] in
            do {
                let audio = try await engine.generateNative(text: text, myRefURL: myURL, nativeRefURL: nativeURL,
                                                            nativeText: nativeText, settings: s, progress: progress) { [weak self] step, i, n in
                    self?.notifyListeners("progress", data: ["step": step == 1 ? "native" : "convert", "part": i, "parts": n])
                }
                self.release()
                call.resolve(["sampleRate": 24000, "pcm16": Self.encode(audio)])
            } catch {
                self.release()
                call.reject(error.localizedDescription)
            }
        }
    }
}
