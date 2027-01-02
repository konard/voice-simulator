import Foundation

@main
struct ScanDataTest {
    static func main() throws {
        var packets = ScanData()
        packets.audio = [12.5, 13.0, 13.5].map { .init(time: $0, fields: ["pcm": "AQI="]) }
        packets.depth = [14.0, 15.0].map { .init(time: $0, fields: [:]) }
        do {
            _ = try packets.encode(sensor: "lidar")
            fatalError("No overlap")
        } catch ScanData.ScanError.noOverlap {}
        packets.depth = [12.25, 12.75, 13.25].map { .init(time: $0, fields: ["width": 64]) }
        let bytes = try packets.encode(sensor: "trueDepth")
        let record = try JSONSerialization.jsonObject(with: bytes) as! [String: Any]
        let depth = record["depth"] as! [[String: Any]]
        let audio = record["audio"] as! [[String: Any]]
        precondition(record["sensor"] as? String == "trueDepth")
        precondition(depth[0]["seconds"] as? Double == 0)
        precondition(depth[1]["seconds"] as? Double == 0.5)
        precondition(audio[0]["seconds"] as? Double == 0.25)
        precondition(audio[2]["seconds"] as? Double == 1.25)
        precondition(audio[1]["pcm"] as? String == "AQI=")
    }
}
