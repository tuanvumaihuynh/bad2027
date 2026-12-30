// Finds faces and their landmarks with the system's own detector, on this machine.
import Foundation
import Vision
import ImageIO
var out: [[String: Any]] = []
for path in CommandLine.arguments.dropFirst() {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let im = CGImageSourceCreateImageAtIndex(src, 0, nil) else { continue }
  let W = Double(im.width), H = Double(im.height)
  let marks = VNDetectFaceLandmarksRequest(), q = VNDetectFaceCaptureQualityRequest()
  try? VNImageRequestHandler(cgImage: im, options: [:]).perform([marks, q])
  for f in marks.results ?? [] {
    let b = f.boundingBox
    if b.width * W < 60 { continue }
    var pts: [String: [[Double]]] = [:]
    func put(_ n: String, _ r: VNFaceLandmarkRegion2D?) { if let r = r { pts[n] = r.pointsInImage(imageSize: CGSize(width: W, height: H)).map { [Double($0.x), H - Double($0.y)] } } }
    let l = f.landmarks
    put("contour", l?.faceContour); put("eyeL", l?.leftEye); put("eyeR", l?.rightEye); put("browL", l?.leftEyebrow); put("browR", l?.rightEyebrow)
    put("nose", l?.nose); put("crest", l?.noseCrest); put("lips", l?.outerLips); put("inner", l?.innerLips); put("pupL", l?.leftPupil); put("pupR", l?.rightPupil)
    let quality = q.results?.first(where: { $0.boundingBox.intersects(b) })?.faceCaptureQuality ?? 0
    out.append(["file": path, "box": [Double(b.minX) * W, H - Double(b.maxY) * H, Double(b.width) * W, Double(b.height) * H], "yaw": (f.yaw?.doubleValue ?? 0) * 57.3, "pitch": (f.pitch?.doubleValue ?? 0) * 57.3, "roll": (f.roll?.doubleValue ?? 0) * 57.3, "q": Double(quality), "conf": Double(l?.confidence ?? 0), "pts": pts])
  }
}
print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
