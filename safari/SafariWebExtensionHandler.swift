//
// Passes the messages of the Safari extension to the running Skarb app.
//
// https://developer.apple.com/documentation/safariservices/messaging-between-the-app-and-javascript-in-a-safari-web-extension
// https://developer.apple.com/documentation/xcode/configuring-app-groups
//

import AppKit
import SafariServices

/// Reason why the app did not answer. The value is the code for the window of the extension.
enum BridgeError: String, Error {
  case notRunning = "not_running"
  case failed
}

@objc(SafariWebExtensionHandler)
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
  /// Identifier of the app.
  private static let app = "by.plotno.skarb"

  /// Group of the app and the extension, whose container has the socket.
  private static let group = "54K55SFZ83.by.plotno.skarb"

  /// Name of the socket of the app.
  private static let socketName = "s.sock"

  /// Number of seconds in which the app has to answer.
  private static let timeout = 5

  /// Answers one message of the extension.
  ///
  /// - sends the message to the app
  /// - opens the app if the message asks to show it and it is closed
  /// - returns the answer or the code of the error
  func beginRequest(with context: NSExtensionContext) {
    let item = context.inputItems.first as? NSExtensionItem
    let message = item?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
    do {
      complete(context, with: try Self.ask(message))
    } catch BridgeError.notRunning where message["type"] as? String == "show" {
      Self.openApp { isOpen in
        let answer: [String: Any] = isOpen ? ["Ok": "done"] : Self.describe(.failed)
        self.complete(context, with: answer)
      }
    } catch {
      complete(context, with: Self.describe(error as? BridgeError ?? .failed))
    }
  }

  private static func describe(_ error: BridgeError) -> [String: Any] {
    ["Err": error.rawValue]
  }

  private func complete(_ context: NSExtensionContext, with answer: Any) {
    let response = NSExtensionItem()
    response.userInfo = [SFExtensionMessageKey: answer]
    context.completeRequest(returningItems: [response])
  }

  /// Opens the app and reports whether it opened.
  private static func openApp(completion: @escaping (Bool) -> Void) {
    guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: app) else {
      completion(false)
      return
    }
    NSWorkspace.shared.openApplication(at: url, configuration: .init()) { _, error in
      completion(error == nil)
    }
  }

  /// Connects to the socket of the app.
  private static func connect() throws -> FileHandle {
    let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    guard let path = container?.appendingPathComponent(socketName).path else {
      throw BridgeError.failed
    }
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    let isCopied = withUnsafeMutableBytes(of: &address.sun_path) { buffer in
      path.utf8CString.withUnsafeBytes { source in
        guard source.count <= buffer.count else {
          return false
        }
        buffer.copyMemory(from: source)
        return true
      }
    }
    guard isCopied else {
      throw BridgeError.failed
    }
    let descriptor = socket(AF_UNIX, SOCK_STREAM, 0)
    guard descriptor >= 0 else {
      throw BridgeError.failed
    }
    let handle = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
    var limit = timeval(tv_sec: timeout, tv_usec: 0)
    let limitSize = socklen_t(MemoryLayout<timeval>.size)
    setsockopt(descriptor, SOL_SOCKET, SO_RCVTIMEO, &limit, limitSize)
    setsockopt(descriptor, SOL_SOCKET, SO_SNDTIMEO, &limit, limitSize)
    var isEnabled: Int32 = 1
    setsockopt(
      descriptor, SOL_SOCKET, SO_NOSIGPIPE, &isEnabled, socklen_t(MemoryLayout<Int32>.size))
    let status = withUnsafePointer(to: &address) { pointer in
      pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { generic in
        Darwin.connect(descriptor, generic, socklen_t(MemoryLayout<sockaddr_un>.size))
      }
    }
    guard status == 0 else {
      throw BridgeError.notRunning
    }
    return handle
  }

  /// Sends a message to the app and reads the answer.
  private static func ask(_ message: [String: Any]) throws -> Any {
    let request = try JSONSerialization.data(withJSONObject: message)
    let connection = try connect()
    try connection.write(contentsOf: request)
    shutdown(connection.fileDescriptor, SHUT_WR)
    guard let answer = try connection.readToEnd() else {
      throw BridgeError.failed
    }
    return try JSONSerialization.jsonObject(with: answer)
  }
}
