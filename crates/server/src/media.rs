//! `/media/<id>`: serves the media library (theme backgrounds, loops) to network screens.
//!
//! A TV cannot use the desktop's `hollyshow-media://` protocol, so the host exposes the same
//! files over HTTP. The id is looked up in the library through [`MediaSource`] (the server never
//! builds a path from the URL) and the file is streamed, with single-range support so a browser
//! can start and seek a video without downloading all of it.

use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use futures_util::stream;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncSeekExt};

use crate::shared::Shared;

/// Where the host keeps its media. Implemented by the desktop shell over its library.
pub trait MediaSource: Send + Sync {
    /// The stored file of a library item, `None` when the id is unknown.
    fn path_of(&self, id: &str) -> Option<PathBuf>;
}

const CHUNK: usize = 256 * 1024;

pub fn content_type(path: &std::path::Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .as_deref()
    {
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("mp4" | "m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mov") => "video/quicktime",
        Some("ogv") => "video/ogg",
        _ => "image/jpeg",
    }
}

/// Parses one `Range: bytes=a-b` / `a-` / `-n` against a file of `len` bytes.
/// `Ok(None)`: no (or an unsupported multi-range) header, serve the whole file.
/// `Err(())`: unsatisfiable, answer 416.
pub fn parse_range(header: Option<&str>, len: u64) -> Result<Option<(u64, u64)>, ()> {
    let Some(spec) = header.and_then(|h| h.trim().strip_prefix("bytes=")) else {
        return Ok(None);
    };
    if spec.contains(',') || len == 0 {
        return Ok(None);
    }
    let (a, b) = spec.split_once('-').ok_or(())?;
    let (start, end) = if a.is_empty() {
        let n: u64 = b.trim().parse().map_err(|_| ())?;
        if n == 0 {
            return Err(());
        }
        (len.saturating_sub(n), len - 1)
    } else {
        let start: u64 = a.trim().parse().map_err(|_| ())?;
        let end = if b.trim().is_empty() {
            len - 1
        } else {
            b.trim().parse::<u64>().map_err(|_| ())?.min(len - 1)
        };
        (start, end)
    };
    if start > end || start >= len {
        return Err(());
    }
    Ok(Some((start, end)))
}

/// Ids are opaque library keys; anything that could address a path is not one.
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 200 && !id.contains(['/', '\\', '\0']) && !id.contains("..")
}

fn status(code: StatusCode) -> Response {
    (code, [(header::CACHE_CONTROL, "no-store")]).into_response()
}

pub async fn serve(
    State(shared): State<Arc<Shared>>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let Some(source) = shared.media_source() else {
        return status(StatusCode::NOT_FOUND);
    };
    if !valid_id(&id) {
        return status(StatusCode::NOT_FOUND);
    }
    let Some(path) = source.path_of(&id) else {
        return status(StatusCode::NOT_FOUND);
    };
    let Ok(mut file) = tokio::fs::File::open(&path).await else {
        return status(StatusCode::NOT_FOUND);
    };
    let Ok(len) = file.metadata().await.map(|m| m.len()) else {
        return status(StatusCode::NOT_FOUND);
    };
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let (start, end, partial) = match parse_range(range, len) {
        Ok(Some((s, e))) => (s, e, true),
        Ok(None) => (0, len.saturating_sub(1), false),
        Err(()) => {
            let mut res = status(StatusCode::RANGE_NOT_SATISFIABLE);
            if let Ok(v) = HeaderValue::from_str(&format!("bytes */{len}")) {
                res.headers_mut().insert(header::CONTENT_RANGE, v);
            }
            return res;
        }
    };
    if start > 0 && file.seek(std::io::SeekFrom::Start(start)).await.is_err() {
        return status(StatusCode::INTERNAL_SERVER_ERROR);
    }
    let remaining = if len == 0 { 0 } else { end - start + 1 };
    let body = Body::from_stream(stream::unfold(
        (file, remaining),
        |(mut f, left)| async move {
            if left == 0 {
                return None;
            }
            let mut buf = vec![0u8; CHUNK.min(left as usize)];
            match f.read(&mut buf).await {
                Ok(0) | Err(_) => None,
                Ok(n) => {
                    buf.truncate(n);
                    Some((Ok::<_, std::io::Error>(buf), (f, left - n as u64)))
                }
            }
        },
    ));

    let mut res = Response::new(body);
    *res.status_mut() = if partial {
        StatusCode::PARTIAL_CONTENT
    } else {
        StatusCode::OK
    };
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(content_type(&path)),
    );
    h.insert(header::CONTENT_LENGTH, HeaderValue::from(remaining));
    h.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    if partial {
        if let Ok(v) = HeaderValue::from_str(&format!("bytes {start}-{end}/{len}")) {
            h.insert(header::CONTENT_RANGE, v);
        }
    }
    // Same-origin page, but the WebGL path reads pixels and wants a CORS-clean image.
    h.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        HeaderValue::from_static("*"),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=3600"),
    );
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges() {
        assert_eq!(parse_range(None, 100), Ok(None));
        assert_eq!(parse_range(Some("bytes=0-9"), 100), Ok(Some((0, 9))));
        assert_eq!(parse_range(Some("bytes=90-"), 100), Ok(Some((90, 99))));
        assert_eq!(parse_range(Some("bytes=-10"), 100), Ok(Some((90, 99))));
        assert_eq!(parse_range(Some("bytes=50-500"), 100), Ok(Some((50, 99))));
        assert_eq!(parse_range(Some("bytes=0-1,5-6"), 100), Ok(None));
        assert_eq!(parse_range(Some("bytes=100-"), 100), Err(()));
        assert_eq!(parse_range(Some("bytes=9-3"), 100), Err(()));
        assert_eq!(parse_range(Some("bytes=x-3"), 100), Err(()));
        assert_eq!(parse_range(Some("bytes=-0"), 100), Err(()));
    }

    #[test]
    fn ids_never_address_paths() {
        assert!(valid_id("openverse-abc123"));
        for bad in ["", "../x", "a/b", "a\\b", "..", "a\0b"] {
            assert!(!valid_id(bad), "{bad:?}");
        }
    }

    #[test]
    fn content_types_follow_the_extension() {
        let ct = |p: &str| content_type(std::path::Path::new(p));
        assert_eq!(ct("a.PNG"), "image/png");
        assert_eq!(ct("a.mp4"), "video/mp4");
        assert_eq!(ct("a.webm"), "video/webm");
        assert_eq!(ct("a"), "image/jpeg");
    }
}
