# Image analysis

The API accepts one JPEG, PNG or WebP file up to 5 MiB. It checks magic bytes and MIME, rejects invalid or animated input, limits decoded images to 25 million pixels and strips metadata by re-encoding to WebP within a 1920-pixel bounding box. Provider calls require an active verified Citizen and explicit processing consent. No evidence or complaint is created. See the [multipart contract](AI_API.md).
