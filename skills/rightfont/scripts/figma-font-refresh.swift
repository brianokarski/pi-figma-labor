// Activates Figma, wiggles the real cursor over its window, then restores cursor and the previous front app.
import Cocoa
guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.figma.Desktop").first else { print("figma not running"); exit(1) }
let pid = app.processIdentifier
let prev = NSWorkspace.shared.frontmostApplication
let orig = CGEvent(source: nil)!.location
app.activate()
usleep(400000)
let wins = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
guard let w = wins.first(where: { ($0[kCGWindowOwnerPID as String] as? Int32) == pid && ($0[kCGWindowLayer as String] as? Int) == 0 }),
      let b = w[kCGWindowBounds as String] as? [String: CGFloat] else { print("no visible figma window"); exit(2) }
let pt = CGPoint(x: b["X"]! + b["Width"]! / 2, y: b["Y"]! + b["Height"]! / 2)
func move(_ p: CGPoint) { CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap) }
for i in 0..<8 { move(CGPoint(x: pt.x + CGFloat(i * 4), y: pt.y + CGFloat(i % 2 * 4))); usleep(40000) }
usleep(300000)
move(orig)
if let prev = prev, prev.processIdentifier != pid { prev.activate() }
print("front was \(prev?.localizedName ?? "?"), wiggled at \(pt)")
