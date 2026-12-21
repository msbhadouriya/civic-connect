# Quality and visual authenticity clues

Approved decoding and metadata stripping use the existing Sharp evidence pipeline. A short side below 320 pixels gives a low-resolution warning. Mean grayscale intensity on a 64x64 sample below 30 or above 225 gives a dark or bright warning. These are heuristics. The provider may flag blur, glare, obstruction or limited context and can suggest visual review. The server always sets `authenticityVerified=false`. Compression or blur has no calibrated deterministic score. A browser capture or absent EXIF does not prove origin.
