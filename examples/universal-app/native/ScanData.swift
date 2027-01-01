import Foundation

/// Preserve packet boundaries and gaps. Relative seconds use one session clock.
struct ScanData {
    struct Packet {
        let time: Double
        let fields: [String: Any]
    }

    var depth: [Packet] = []
    var audio: [Packet] = []

    func encode(sensor: String) throws -> Data {
        guard let firstFrame = depth.first, let lastFrame = depth.last,
              let firstSound = audio.first, let lastSound = audio.last,
              min(lastFrame.time, lastSound.time) - max(firstFrame.time, firstSound.time) >= 0.5
        else { throw ScanError.noOverlap }
        let start = min(firstFrame.time, firstSound.time)
        func relative(_ packet: Packet) -> [String: Any] {
            var result = packet.fields
            result["seconds"] = packet.time - start
            return result
        }
        return try JSONSerialization.data(withJSONObject: [
            "schema": "voice-simulator/head-scan/1",
            "sensor": sensor,
            "depth": depth.map(relative),
            "audio": audio.map(relative)
        ])
    }

    enum ScanError: LocalizedError {
        case noOverlap
        case unsupported
        case denied
        case cancelled
        var errorDescription: String? {
            switch self {
            case .noOverlap: return "No overlapping audio and calibrated depth. Retry with the app active."
            case .unsupported: return "This camera and microphone configuration is unavailable."
            case .denied: return "Allow camera and microphone access in Settings."
            case .cancelled: return "Scan discarded."
            }
        }
    }
}
