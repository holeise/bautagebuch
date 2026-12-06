import CryptoKit
import Foundation

enum TransferFailure: String, Error {
    case download, checksum, disk, conflict
}

struct ArchiveJob: Decodable, Sendable {
    let id: UUID
    let lease: UUID
    let path: String
    let sha256: String
    let bytes: Int64
    let url: URL
}

struct ArchiveCloudTarget: Decodable {
    let id: UUID
    let path: String
}

struct ArchiveCloudUpdate: Encodable {
    let id: UUID
    let cloud: String
}

struct ArchiveCloudReport: Encodable {
    let updates: [ArchiveCloudUpdate]
}

struct ArchiveResult: Encodable {
    let id: UUID
    let lease: UUID
    let sha256: String?
    let cloud: String?
    let error: String?
}

enum ArchiveFiles {
    static func target(in root: URL, path: String) throws -> URL {
        let segments = path.split(separator: "/", omittingEmptySubsequences: false)
        guard segments.first == "Unser Hausbau", segments.count >= 4,
              segments.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." && !$0.contains(":") && !$0.contains("\\") }) else {
            throw TransferFailure.conflict
        }
        var current = root
        for (index, segment) in segments.enumerated() {
            current = current.appendingPathComponent(String(segment), isDirectory: index < segments.count - 1)
            if (try? current.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true {
                throw TransferFailure.conflict
            }
        }
        return current
    }

    static func matches(_ url: URL, job: ArchiveJob) throws -> Bool {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard values.isRegularFile == true, values.isSymbolicLink == false, values.fileSize.map(Int64.init) == job.bytes else { return false }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        var hash = SHA256()
        while let block = try file.read(upToCount: 128 * 1024), !block.isEmpty {
            hash.update(data: block)
        }
        return hash.finalize().map { String(format: "%02x", $0) }.joined() == job.sha256
    }

    static func cloudIndicator(_ url: URL) -> String {
        guard let values = try? url.resourceValues(forKeys: [
            .isUbiquitousItemKey, .ubiquitousItemIsUploadedKey, .ubiquitousItemUploadingErrorKey
        ]), values.isUbiquitousItem == true else { return "unknown" }
        if values.ubiquitousItemUploadingError != nil { return "error" }
        if values.ubiquitousItemIsUploaded == true { return "uploaded" }
        if values.ubiquitousItemIsUploaded == false { return "waiting" }
        return "unknown"
    }
}

final class ArchiveTransport: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    // Refuse redirects so the pairing credential cannot be forwarded to another host.
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 45
        configuration.timeoutIntervalForResource = 25 * 60
        return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    }()

    func request(_ origin: URL, _ route: String, token: String, body: Data? = nil, method: String = "POST") async throws -> (Data, Int) {
        var request = URLRequest(url: origin.appending(path: "/api/archiv/\(route)"))
        request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw TransferFailure.download }
        return (data, http.statusCode)
    }

    func download(_ job: ArchiveJob, to partial: URL, progress: @escaping @Sendable (Double) -> Void) async throws {
        guard job.url.scheme == "https", job.bytes > 0 else { throw TransferFailure.download }
        let files = FileManager.default
        if !files.fileExists(atPath: partial.path) && !files.createFile(atPath: partial.path, contents: nil) {
            throw TransferFailure.disk
        }
        let handle = try FileHandle(forWritingTo: partial)
        defer { try? handle.close() }
        var offset = try handle.seekToEnd()
        guard UInt64(job.bytes) >= offset else { throw TransferFailure.checksum }
        if offset == job.bytes { return }
        var request = URLRequest(url: job.url)
        request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        if offset > 0 { request.setValue("bytes=\(offset)-", forHTTPHeaderField: "Range") }

        let (stream, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw TransferFailure.download }
        if http.statusCode == 200 {
            if offset > 0 {
                try handle.truncate(atOffset: 0)
                try handle.seek(toOffset: 0)
                offset = 0
            }
        } else if http.statusCode == 206 {
            guard http.value(forHTTPHeaderField: "Content-Range") == "bytes \(offset)-\(job.bytes - 1)/\(job.bytes)" else {
                throw TransferFailure.download
            }
        } else { throw TransferFailure.download }
        var buffer = Data()
        buffer.reserveCapacity(128 * 1024)
        for try await byte in stream {
            buffer.append(byte)
            if buffer.count == 128 * 1024 {
                guard offset + UInt64(buffer.count) <= UInt64(job.bytes) else { throw TransferFailure.checksum }
                do { try handle.write(contentsOf: buffer) } catch { throw TransferFailure.disk }
                offset += UInt64(buffer.count)
                buffer.removeAll(keepingCapacity: true)
                progress(Double(offset) / Double(job.bytes))
            }
        }
        guard offset + UInt64(buffer.count) == UInt64(job.bytes) else { throw TransferFailure.download }
        do {
            try handle.write(contentsOf: buffer)
            try handle.synchronize()
        } catch { throw TransferFailure.disk }
        progress(1)
    }
}
