//! Capo song sync: fetch the user's songs from a Capo server and store them in the local library.
//! Network and storage are separated so each is testable: [`fetch_all`] (async, over a
//! [`CapoSource`]) then [`store_songs`] (sync, run inside `AppService::write_library_if`).

use crate::host::storage as storage_err;
use crate::state::{blocking, now_ms, AppState};
use hollyshow_app::AppService;
use hollyshow_core::{LibraryScope, Song, WireError};
use hollyshow_songs::capo::{capo_song_id, song_from_capo, CapoSong};
use hollyshow_storage_api::{Repos, SettingsRepo};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::net::IpAddr;
use std::sync::Arc;
use std::time::Duration;
use tauri::State;

const MAX_PAGES: usize = 1000;
const MAX_BODY: usize = 32 * 1024 * 1024;
const PAGE_SIZE: u32 = 200;

#[derive(Debug, PartialEq)]
pub enum CapoError {
    Unauthorized,
    Network(String),
    Protocol(String),
    BadUrl(String),
}

impl std::fmt::Display for CapoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unauthorized => f.write_str("token invalido o revocado"),
            Self::Network(m) => write!(f, "sin conexion con Capo: {m}"),
            Self::Protocol(m) => write!(f, "respuesta inesperada de Capo: {m}"),
            Self::BadUrl(m) => write!(f, "URL de Capo no valida: {m}"),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct Page {
    pub songs: Vec<CapoSong>,
    pub next_cursor: Option<String>,
    pub server_time: String,
}

#[allow(async_fn_in_trait)]
pub trait CapoSource {
    async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError>;
}

fn is_private_host(host: &str) -> bool {
    if host.eq_ignore_ascii_case("localhost") || host.ends_with(".local") || host.ends_with(".lan")
    {
        return true;
    }
    match host.trim_matches(['[', ']']).parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() || ip.is_link_local(),
        Ok(IpAddr::V6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00,
        Err(_) => false,
    }
}

/// `https` anywhere; plain `http` only for loopback / private-network hosts (a Capo on the LAN or
/// a development server). No credentials in the URL.
pub fn check_base_url(raw: &str) -> Result<reqwest::Url, CapoError> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|e| CapoError::BadUrl(e.to_string()))?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err(CapoError::BadUrl(
            "no se admiten credenciales en la URL".into(),
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| CapoError::BadUrl("falta el host".into()))?;
    match url.scheme() {
        "https" => Ok(url),
        "http" if is_private_host(host) => Ok(url),
        "http" => Err(CapoError::BadUrl(
            "fuera de la red local se requiere https".into(),
        )),
        s => Err(CapoError::BadUrl(format!("esquema no admitido: {s}"))),
    }
}

pub struct HttpSource {
    client: reqwest::Client,
    endpoint: reqwest::Url,
    token: String,
    max_body: usize,
}

/// `<base path>/api/v1/songs`, keeping any sub-path Capo is hosted under.
fn songs_endpoint(base: &reqwest::Url) -> Result<reqwest::Url, CapoError> {
    let mut url = base.clone();
    // An address copied from Capo's own pages (`/dashboard/...`) means Capo's root.
    let under_dashboard = url
        .path_segments()
        .and_then(|mut p| p.position(|s| s == "dashboard"));
    if let Some(i) = under_dashboard {
        let root: Vec<String> = url
            .path_segments()
            .map(|p| p.take(i).map(str::to_string).collect())
            .unwrap_or_default();
        url.set_path(&root.join("/"));
    }
    url.path_segments_mut()
        .map_err(|_| CapoError::BadUrl("URL base no valida".into()))?
        .pop_if_empty()
        .extend(["api", "v1", "songs"]);
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

impl HttpSource {
    pub fn new(base_url: &str, token: &str) -> Result<Self, CapoError> {
        let base = check_base_url(base_url)?;
        let endpoint = songs_endpoint(&base)?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(concat!("HollyShow/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| CapoError::Network(e.to_string()))?;
        Ok(Self {
            client,
            endpoint,
            token: token.trim().to_string(),
            max_body: MAX_BODY,
        })
    }
}

impl CapoSource for HttpSource {
    async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError> {
        let mut req = self
            .client
            .get(self.endpoint.clone())
            .bearer_auth(&self.token)
            // Words only: the projector shows no chords and this keeps them out of the slides.
            .query(&[
                ("limit", PAGE_SIZE.to_string()),
                ("chords", "false".to_string()),
            ]);
        if let Some(s) = since {
            req = req.query(&[("updated_since", s)]);
        }
        if let Some(c) = cursor {
            req = req.query(&[("cursor", c)]);
        }
        let mut res = req
            .send()
            .await
            .map_err(|e| CapoError::Network(e.to_string()))?;
        match res.status().as_u16() {
            200 => {}
            401 | 403 => return Err(CapoError::Unauthorized),
            s => return Err(CapoError::Protocol(format!("HTTP {s}"))),
        }
        let too_big = || CapoError::Protocol("respuesta demasiado grande".into());
        if res
            .content_length()
            .is_some_and(|n| usize::try_from(n).map_or(true, |n| n > self.max_body))
        {
            return Err(too_big());
        }
        let mut bytes: Vec<u8> = Vec::new();
        while let Some(chunk) = res
            .chunk()
            .await
            .map_err(|e| CapoError::Network(e.to_string()))?
        {
            if bytes.len() + chunk.len() > self.max_body {
                return Err(too_big());
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|e| CapoError::Protocol(e.to_string()))
    }
}

/// Reads every page. Returns the songs and the FIRST page's `server_time` (the next sync's
/// `updated_since`, so edits made while paging are picked up again rather than missed).
pub async fn fetch_all(
    src: &impl CapoSource,
    since: Option<&str>,
) -> Result<(Vec<CapoSong>, String), CapoError> {
    let mut songs = Vec::new();
    let mut seen = HashSet::new();
    let mut page = src.page(since, None).await?;
    // The next sync's `updated_since`: must be a real timestamp, never empty or garbage.
    chrono::DateTime::parse_from_rfc3339(&page.server_time)
        .map_err(|e| CapoError::Protocol(format!("server_time no valido: {e}")))?;
    let server_time = page.server_time.clone();
    for _ in 0..MAX_PAGES {
        songs.append(&mut page.songs);
        let Some(c) = page.next_cursor.take() else {
            return Ok((songs, server_time));
        };
        if !seen.insert(c.clone()) {
            return Err(CapoError::Protocol("paginacion repetida".into()));
        }
        page = src.page(since, Some(&c)).await?;
    }
    Err(CapoError::Protocol("demasiadas paginas".into()))
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct CapoSyncReport {
    pub added: u32,
    pub updated: u32,
    pub skipped: u32,
    pub failed: Vec<(String, String)>,
    /// `(title, message)` for songs imported with something left out.
    pub warnings: Vec<(String, String)>,
    /// Titles of songs brought from Capo that it no longer sends (deleted there, or out of the
    /// token's reach). They stay in the library.
    pub missing: Vec<String>,
}

/// Upserts `published` songs by their deterministic id. Other statuses are skipped and nothing
/// is ever deleted. A song that cannot be mapped or saved is reported and the rest continue.
pub fn store_songs(repos: &Repos, songs: &[CapoSong], now_ms: i64) -> CapoSyncReport {
    let mut report = CapoSyncReport::default();
    for c in songs {
        if c.status != "published" {
            report.skipped += 1;
            continue;
        }
        let updated_at = chrono::DateTime::parse_from_rfc3339(&c.updated_at)
            .map(|d| d.timestamp_millis())
            .unwrap_or(now_ms);
        let (song, warnings) = match song_from_capo(c, updated_at) {
            Ok(s) => s,
            Err(e) => {
                report.failed.push((c.title.clone(), e.to_string()));
                continue;
            }
        };
        let local = repos.songs.get(&capo_song_id(&c.id)).ok().flatten();
        // Edited here after Capo's last change: kept, until Capo changes it again.
        if local.as_ref().is_some_and(|l| l.updated_at > updated_at) {
            report.skipped += 1;
            report.warnings.push((
                c.title.clone(),
                "editada aquí: se conserva tu versión".into(),
            ));
            continue;
        }
        let existed = local.is_some();
        let song = match local {
            Some(local) => keep_local_fields(song, local),
            None => song,
        };
        report
            .warnings
            .extend(warnings.into_iter().map(|w| (c.title.clone(), w)));
        match repos.songs.save(&song) {
            Ok(()) if existed => report.updated += 1,
            Ok(()) => report.added += 1,
            Err(e) => report.failed.push((c.title.clone(), e.to_string())),
        }
    }
    report
}

/// What Capo does not send survives an update from it.
fn keep_local_fields(mut song: Song, local: Song) -> Song {
    song.theme_id = local.theme_id;
    song.alt_title = song.alt_title.or(local.alt_title);
    song.copyright = song.copyright.or(local.copyright);
    song.ccli = song.ccli.or(local.ccli);
    song.created_at = local.created_at;
    let sections: HashSet<_> = song.sections.iter().map(|s| s.id.clone()).collect();
    for arrangement in local.arrangements {
        let new = song.arrangements.iter().all(|a| a.id != arrangement.id);
        if new
            && arrangement.id.as_str() != "capo"
            && arrangement.sequence.iter().all(|s| sections.contains(s))
        {
            song.arrangements.push(arrangement);
        }
    }
    song
}

/// Titles of the library's Capo songs that are not among `sent`.
fn missing_in_capo(repos: &Repos, sent: &HashSet<String>) -> Result<Vec<String>, WireError> {
    let all = repos.songs.search("", 100_000).map_err(storage_err)?;
    Ok(all
        .into_iter()
        .filter(|s| {
            s.id.as_str()
                .strip_prefix("capo:")
                .is_some_and(|id| !sent.contains(id))
        })
        .map(|s| s.title)
        .collect())
}

const KEY_URL: &str = "capo.url";
const KEY_TOKEN: &str = "capo.token";
const KEY_LAST_SYNC: &str = "capo.last_sync";
const KEY_IMPORTER: &str = "capo.importer_version";
/// Bump when the importer reads Capo lyrics differently: the next sync then re-imports all songs.
const IMPORTER_VERSION: &str = "8";
/// The version that differs from [`IMPORTER_VERSION`] only in not reading Capo's parts.
const BEFORE_PARTS: &str = "4";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CapoConfig {
    pub url: Option<String>,
    pub connected: bool,
    pub last_sync: Option<String>,
}

fn wire(e: CapoError) -> WireError {
    let code = match e {
        CapoError::Unauthorized => "capo_unauthorized",
        CapoError::Network(_) => "capo_network",
        CapoError::Protocol(_) => "capo_protocol",
        CapoError::BadUrl(_) => "capo_url",
    };
    WireError {
        code: code.into(),
        message: e.to_string(),
    }
}

/// Incremental syncs re-fetch this far behind the stored cursor: Capo stamps `updated_at` with
/// the transaction start, so a song committed just after the export snapshot can carry a stamp
/// older than the reported `server_time`. Upserts are idempotent and `updated_since` inclusive.
const SYNC_OVERLAP_MINUTES: i64 = 5;

/// The `updated_since` for an incremental run, or None (full sync) if the stored cursor is not
/// a valid RFC 3339 timestamp.
fn since_with_margin(stored: &str) -> Option<String> {
    let t = chrono::DateTime::parse_from_rfc3339(stored).ok()?;
    let t = t.checked_sub_signed(chrono::Duration::minutes(SYNC_OVERLAP_MINUTES))?;
    Some(
        t.with_timezone(&chrono::Utc)
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    )
}

/// Capo's own `updated_since` filter; a stamp that cannot be read counts as changed.
fn changed_since(song: &CapoSong, since: &str) -> bool {
    let time = |t: &str| chrono::DateTime::parse_from_rfc3339(t).ok();
    match (time(&song.updated_at), time(since)) {
        (Some(updated), Some(since)) => updated >= since,
        _ => true,
    }
}

/// One sync: fetch (async, before any lock), then store under the library gate. `capo.last_sync`
/// moves forward only once the songs are safely stored. Refuses to start in worship mode, before
/// any network traffic.
pub async fn run_sync(
    app: &Arc<AppService>,
    settings: &Arc<dyn SettingsRepo>,
    src: &impl CapoSource,
    full: bool,
    now_ms: i64,
) -> Result<CapoSyncReport, WireError> {
    app.ensure_unlocked()?;
    let st = settings.clone();
    let importer = blocking(move || st.get(KEY_IMPORTER))
        .await?
        .map_err(storage_err)?;
    let version = importer.as_deref();
    // Where an incremental run starts; none for a full one.
    let since = if full || !matches!(version, Some(IMPORTER_VERSION | BEFORE_PARTS)) {
        None
    } else {
        let st = settings.clone();
        let stored = blocking(move || st.get(KEY_LAST_SYNC))
            .await?
            .map_err(storage_err)?;
        stored.as_deref().and_then(since_with_margin)
    };
    // While Capo has not been seen sending parts, ask for everything: a song whose parts are new
    // to us has not changed there, so an incremental answer would never bring it.
    let probing = version != Some(IMPORTER_VERSION);
    // The whole list every time: only so can a song that is gone from Capo be noticed.
    let (mut songs, server_time) = fetch_all(src, None).await.map_err(wire)?;
    let sent: HashSet<String> = songs.iter().map(|s| s.id.clone()).collect();
    let has_parts = songs.iter().any(|s| !s.sections.is_empty());
    if !(probing && has_parts) {
        // Store only what changed since the last run, so that songs that did not change are not
        // written again.
        if let Some(since) = &since {
            songs.retain(|s| changed_since(s, since));
        }
    }
    let (app, settings) = (app.clone(), settings.clone());
    blocking(move || {
        let mut report = app.write_library_if(
            LibraryScope::Songs,
            |r: &CapoSyncReport| r.added + r.updated > 0,
            || Ok(store_songs(app.repos(), &songs, now_ms)),
        )?;
        report.missing = missing_in_capo(app.repos(), &sent)?;
        settings
            .set(KEY_LAST_SYNC, &server_time)
            .map_err(storage_err)?;
        let read_as = if probing && !has_parts {
            BEFORE_PARTS
        } else {
            IMPORTER_VERSION
        };
        settings.set(KEY_IMPORTER, read_as).map_err(storage_err)?;
        Ok(report)
    })
    .await?
}

fn not_connected() -> WireError {
    WireError {
        code: "capo_not_connected".into(),
        message: "Capo no esta conectado".into(),
    }
}

fn saved_credentials(settings: &dyn SettingsRepo) -> Result<(String, String), WireError> {
    let url = settings.get(KEY_URL).map_err(storage_err)?;
    let token = settings.get(KEY_TOKEN).map_err(storage_err)?;
    match (url, token) {
        (Some(u), Some(t)) if !u.is_empty() && !t.is_empty() => Ok((u, t)),
        _ => Err(not_connected()),
    }
}

/// Incremental sync with the saved credentials (shared by `capo_sync` and the start-up sync).
async fn sync_saved(state: &AppState) -> Result<CapoSyncReport, WireError> {
    let settings = state.app.repos().settings.clone();
    let st = settings.clone();
    let (url, token) = blocking(move || saved_credentials(&*st)).await??;
    let src = HttpSource::new(&url, &token).map_err(wire)?;
    run_sync(&state.app, &settings, &src, false, now_ms()).await
}

/// Background sync at start-up when a Capo is connected. Only logs: it never blocks start-up,
/// shows a dialog or fails the app (worship mode simply skips it).
pub fn sync_on_start(state: AppState) {
    tauri::async_runtime::spawn(async move {
        let st = state.app.repos().settings.clone();
        match blocking(move || st.get(KEY_TOKEN)).await {
            Ok(Ok(Some(t))) if !t.is_empty() => {}
            _ => return,
        }
        match sync_saved(&state).await {
            Ok(r) => log::info!(
                "Capo sync: {} added, {} updated, {} skipped, {} failed",
                r.added,
                r.updated,
                r.skipped,
                r.failed.len()
            ),
            Err(e) => log::warn!("Capo sync skipped: {} ({})", e.code, e.message),
        }
    });
}

#[tauri::command(async)]
pub fn capo_get_config(state: State<'_, AppState>) -> Result<CapoConfig, WireError> {
    let s = &*state.app.repos().settings;
    let get = |k: &str| s.get(k).map_err(storage_err);
    Ok(CapoConfig {
        url: get(KEY_URL)?,
        connected: get(KEY_TOKEN)?.is_some(),
        last_sync: get(KEY_LAST_SYNC)?,
    })
}

#[tauri::command]
pub async fn capo_connect(
    state: State<'_, AppState>,
    url: String,
    token: String,
) -> Result<CapoSyncReport, WireError> {
    let src = HttpSource::new(&url, &token).map_err(wire)?;
    let settings = state.app.repos().settings.clone();
    let report = run_sync(&state.app, &settings, &src, true, now_ms()).await?;
    // Credentials are saved only once they have been proven to work.
    blocking(move || {
        let saved = settings
            .set(KEY_URL, url.trim())
            .and_then(|()| settings.set(KEY_TOKEN, token.trim()));
        if let Err(e) = saved {
            // Do not leave a cursor that belongs to a server we failed to remember.
            let _ = settings.remove(KEY_LAST_SYNC);
            return Err(storage_err(e));
        }
        Ok(())
    })
    .await??;
    Ok(report)
}

#[tauri::command]
pub async fn capo_sync(state: State<'_, AppState>) -> Result<CapoSyncReport, WireError> {
    sync_saved(&state).await
}

#[tauri::command(async)]
pub fn capo_disconnect(state: State<'_, AppState>) -> Result<(), WireError> {
    let s = &*state.app.repos().settings;
    for k in [KEY_URL, KEY_TOKEN, KEY_LAST_SYNC, KEY_IMPORTER] {
        s.remove(k).map_err(storage_err)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use hollyshow_storage_api::Repos;
    use std::sync::Mutex;

    fn cs(id: &str, title: &str, lyrics: Option<&str>, status: &str) -> CapoSong {
        CapoSong {
            id: id.into(),
            title: title.into(),
            artist: None,
            key: None,
            bpm: None,
            lyrics: lyrics.map(String::from),
            status: status.into(),
            tags: vec![],
            updated_at: "2026-01-02T03:04:05Z".into(),
            sections: vec![],
            order: vec![],
        }
    }

    struct Fake {
        pages: Mutex<Vec<Result<Page, CapoError>>>,
        calls: Mutex<Vec<(Option<String>, Option<String>)>>,
    }
    impl Fake {
        fn new(pages: Vec<Result<Page, CapoError>>) -> Self {
            Self {
                pages: Mutex::new(pages.into_iter().rev().collect()),
                calls: Mutex::default(),
            }
        }
    }
    impl CapoSource for Fake {
        async fn page(&self, since: Option<&str>, cursor: Option<&str>) -> Result<Page, CapoError> {
            self.calls
                .lock()
                .unwrap()
                .push((since.map(Into::into), cursor.map(Into::into)));
            self.pages
                .lock()
                .unwrap()
                .pop()
                .expect("unexpected extra request")
        }
    }
    fn page(songs: Vec<CapoSong>, next: Option<&str>, t: &str) -> Result<Page, CapoError> {
        Ok(Page {
            songs,
            next_cursor: next.map(Into::into),
            server_time: t.into(),
        })
    }

    #[tokio::test]
    async fn follows_cursors_and_keeps_the_first_server_time() {
        let f = Fake::new(vec![
            page(
                vec![cs("1", "A", Some("[G]a"), "published")],
                Some("c1"),
                "2026-01-01T00:00:00Z",
            ),
            page(
                vec![cs("2", "B", Some("[G]b"), "published")],
                None,
                "2026-01-01T00:00:09Z",
            ),
        ]);
        let (songs, t) = fetch_all(&f, Some("S")).await.unwrap();
        assert_eq!(songs.len(), 2);
        assert_eq!(t, "2026-01-01T00:00:00Z");
        let calls = f.calls.lock().unwrap();
        assert_eq!(calls[0], (Some("S".into()), None));
        assert_eq!(calls[1], (Some("S".into()), Some("c1".into())));
    }

    #[tokio::test]
    async fn a_repeated_cursor_is_a_protocol_error() {
        let f = Fake::new(vec![
            page(vec![], Some("c"), "2026-01-01T00:00:00Z"),
            page(vec![], Some("c"), "2026-01-01T00:00:00Z"),
        ]);
        assert!(matches!(
            fetch_all(&f, None).await,
            Err(CapoError::Protocol(_))
        ));
    }

    fn published(id: &str, updated_at: &str, lyrics: &str) -> CapoSong {
        let mut c = cs(id, id, Some(lyrics), "published");
        c.updated_at = updated_at.into();
        c
    }

    #[tokio::test]
    async fn a_song_edited_here_is_kept_until_it_changes_in_capo() {
        let (_app, repos) = svc();
        let first = published("1", "2026-01-01T00:00:00Z", "uno");
        store_songs(&repos, std::slice::from_ref(&first), 5);
        let mut mine = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        mine.sections[0].lyrics = "mi arreglo".into();
        mine.updated_at += 1_000;
        repos.songs.save(&mine).unwrap();

        let again = store_songs(&repos, std::slice::from_ref(&first), 6);
        assert_eq!((again.updated, again.warnings.len()), (0, 1));
        let kept = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        assert_eq!(kept.sections[0].lyrics, "mi arreglo");

        let newer = published("1", "2030-01-01T00:00:00Z", "dos");
        assert_eq!(store_songs(&repos, &[newer], 7).updated, 1);
        let replaced = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        assert_eq!(replaced.sections[0].lyrics, "dos");
    }

    #[tokio::test]
    async fn an_update_from_capo_keeps_what_only_exists_here() {
        let (_app, repos) = svc();
        store_songs(&repos, &[published("1", "2026-01-01T00:00:00Z", "uno")], 5);
        let mut song = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        song.theme_id = Some(hollyshow_core::ThemeId::new("noche"));
        song.ccli = Some("123".into());
        repos.songs.save(&song).unwrap();
        store_songs(&repos, &[published("1", "2030-01-01T00:00:00Z", "dos")], 6);
        let after = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        assert_eq!(after.theme_id.as_ref().map(|t| t.as_str()), Some("noche"));
        assert_eq!(after.ccli.as_deref(), Some("123"));
    }

    #[tokio::test]
    async fn songs_capo_no_longer_sends_are_reported_and_left_alone() {
        let (app, repos) = svc();
        let old = published("gone", "2026-01-01T00:00:00Z", "[G]a");
        let stays = published("stays", "2026-01-01T00:00:00Z", "[G]b");
        store_songs(&repos, &[old, stays.clone()], 5);
        repos.settings.set(KEY_IMPORTER, IMPORTER_VERSION).unwrap();
        repos
            .settings
            .set(KEY_LAST_SYNC, "2026-02-01T00:00:00Z")
            .unwrap();
        let f = Fake::new(vec![page(vec![stays], None, "2026-03-01T00:00:00Z")]);
        let report = run_sync(&app, &repos.settings, &f, false, 6).await.unwrap();
        assert_eq!(report.missing, ["gone"]);
        // The unchanged one is not written again.
        assert_eq!((report.added, report.updated), (0, 0));
        assert!(repos.songs.get(&capo_song_id("gone")).unwrap().is_some());
    }

    #[tokio::test]
    async fn unauthorized_propagates() {
        let f = Fake::new(vec![Err(CapoError::Unauthorized)]);
        assert_eq!(
            fetch_all(&f, None).await.unwrap_err(),
            CapoError::Unauthorized
        );
    }

    fn repos() -> Repos {
        hollyshow_storage_api::memory::MemoryStore::repos()
    }

    #[test]
    fn store_adds_then_updates_without_duplicating() {
        let r = repos();
        let songs = vec![
            cs("1", "Amén", Some("[G]uno"), "published"),
            cs("2", "Amén", Some("[G]dos"), "published"),
        ];
        let first = store_songs(&r, &songs, 10);
        assert_eq!(
            (
                first.added,
                first.updated,
                first.skipped,
                first.failed.len()
            ),
            (2, 0, 0, 0)
        );
        let second = store_songs(&r, &songs, 20);
        assert_eq!((second.added, second.updated), (0, 2));
        assert_eq!(r.songs.search("", 100).unwrap().len(), 2);
    }

    #[test]
    fn archived_and_draft_songs_are_skipped_and_never_deleted() {
        let r = repos();
        store_songs(&r, &[cs("1", "A", Some("[G]a"), "published")], 10);
        let rep = store_songs(
            &r,
            &[
                cs("1", "A", Some("[G]a"), "archived"),
                cs("2", "B", Some("[G]b"), "draft"),
            ],
            20,
        );
        assert_eq!(rep.skipped, 2);
        assert!(r.songs.get(&capo_song_id("1")).unwrap().is_some());
        assert!(r.songs.get(&capo_song_id("2")).unwrap().is_none());
    }

    #[test]
    fn a_bad_song_is_reported_and_does_not_stop_the_rest() {
        let r = repos();
        let rep = store_songs(
            &r,
            &[
                cs("1", "Sin letra", None, "published"),
                cs("2", "Buena", Some("[G]ok"), "published"),
            ],
            10,
        );
        assert_eq!(rep.added, 1);
        assert_eq!(rep.failed.len(), 1);
        assert_eq!(rep.failed[0].0, "Sin letra");
    }

    #[test]
    fn base_url_policy() {
        assert!(check_base_url("https://capo.example.com").is_ok());
        assert!(check_base_url("http://localhost:3000").is_ok());
        assert!(check_base_url("http://127.0.0.1:3000").is_ok());
        assert!(check_base_url("http://192.168.1.20:3000").is_ok());
        assert!(check_base_url("http://capo.example.com").is_err());
        assert!(check_base_url("ftp://capo.example.com").is_err());
        assert!(check_base_url("not a url").is_err());
        assert!(check_base_url("https://user:pw@capo.example.com").is_err());
    }

    async fn serve_once(response: String) -> (u16, tokio::task::JoinHandle<String>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let h = tokio::spawn(async move {
            let (mut s, _) = listener.accept().await.unwrap();
            let mut buf = vec![0u8; 8192];
            let mut got = String::new();
            while !got.contains("\r\n\r\n") {
                let n = s.read(&mut buf).await.unwrap();
                if n == 0 {
                    break;
                }
                got.push_str(&String::from_utf8_lossy(&buf[..n]));
            }
            s.write_all(response.as_bytes()).await.unwrap();
            s.shutdown().await.unwrap();
            got
        });
        (port, h)
    }

    fn http_response(status: &str, body: &str) -> String {
        format!(
            "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }

    #[tokio::test]
    async fn http_source_sends_bearer_and_parses_a_page() {
        let body = r#"{"songs":[{"id":"1","title":"A","artist":null,"key":null,"bpm":null,"lyrics":"[G]a","status":"published","tags":[],"updated_at":"2026-01-02T03:04:05Z"}],"next_cursor":null,"server_time":"2026-01-01T00:00:00Z"}"#;
        let (port, h) = serve_once(http_response("200 OK", body)).await;
        let src = HttpSource::new(&format!("http://127.0.0.1:{port}"), " capo_tok ").unwrap();
        let page = src.page(None, None).await.unwrap();
        assert_eq!(page.songs.len(), 1);
        assert_eq!(page.server_time, "2026-01-01T00:00:00Z");
        let req = h.await.unwrap();
        assert!(req.starts_with("GET /api/v1/songs?limit=200"), "{req}");
        assert!(
            req.to_lowercase()
                .contains("authorization: bearer capo_tok\r\n"),
            "{req}"
        );
    }

    #[tokio::test]
    async fn http_401_is_unauthorized() {
        let (port, _h) = serve_once(http_response("401 Unauthorized", "{}")).await;
        let src = HttpSource::new(&format!("http://127.0.0.1:{port}"), "capo_tok").unwrap();
        assert_eq!(
            src.page(None, None).await.unwrap_err(),
            CapoError::Unauthorized
        );
    }

    #[tokio::test]
    async fn http_non_json_200_is_a_protocol_error() {
        let (port, _h) = serve_once(http_response("200 OK", "<html>nope</html>")).await;
        let src = HttpSource::new(&format!("http://127.0.0.1:{port}"), "capo_tok").unwrap();
        assert!(matches!(
            src.page(None, None).await,
            Err(CapoError::Protocol(_))
        ));
    }

    #[tokio::test]
    async fn server_time_must_be_rfc3339() {
        for bad in ["", "garbage", "2026-01-01"] {
            let f = Fake::new(vec![page(vec![], None, bad)]);
            assert!(
                matches!(fetch_all(&f, None).await, Err(CapoError::Protocol(_))),
                "{bad:?}"
            );
        }
        let f = Fake::new(vec![page(vec![], None, "2026-01-01T00:00:00+02:00")]);
        assert!(fetch_all(&f, None).await.is_ok());
    }

    /// The shape Capo exports since it was narrowed to the song list and lyrics.
    #[test]
    fn a_song_with_only_title_artist_and_lyrics_is_accepted() {
        let page: Page = serde_json::from_str(
            r#"{"songs":[{"id":"a","title":"Santo","artist":null,"lyrics":"Santo","updated_at":"2026-12-27T00:00:00Z"}],
               "next_cursor":null,"server_time":"2026-12-27T00:00:00Z"}"#,
        )
        .expect("page parses");
        assert_eq!(page.songs[0].status, "published");
    }

    #[test]
    fn endpoint_keeps_the_base_path() {
        for (base, want) in [
            ("https://host", "https://host/api/v1/songs"),
            ("https://host/", "https://host/api/v1/songs"),
            ("https://host/capo", "https://host/capo/api/v1/songs"),
            ("https://host/capo/", "https://host/capo/api/v1/songs"),
            // Pasted from the browser while creating the token.
            (
                "https://host/dashboard/settings",
                "https://host/api/v1/songs",
            ),
            (
                "https://host/capo/dashboard",
                "https://host/capo/api/v1/songs",
            ),
        ] {
            let url = check_base_url(base).unwrap();
            assert_eq!(songs_endpoint(&url).unwrap().as_str(), want, "{base}");
        }
    }

    #[tokio::test]
    async fn chunked_body_over_the_cap_is_rejected() {
        let chunk = "a".repeat(1024);
        let mut body = String::new();
        for _ in 0..8 {
            body.push_str(&format!("{:x}\r\n{chunk}\r\n", chunk.len()));
        }
        body.push_str("0\r\n\r\n");
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{body}"
        );
        let (port, _h) = serve_once(resp).await;
        let mut src = HttpSource::new(&format!("http://127.0.0.1:{port}"), "t").unwrap();
        src.max_body = 2048;
        match src.page(None, None).await {
            Err(CapoError::Protocol(m)) => assert!(m.contains("demasiado grande"), "{m}"),
            other => panic!("{other:?}"),
        }
    }

    // ---- run_sync ----------------------------------------------------------------------------

    use hollyshow_app::{AppService, ClientCtx};
    use hollyshow_core::Command;
    use hollyshow_engine::Engine;
    use hollyshow_songs::DefaultSplitter;

    fn svc() -> (Arc<AppService>, Repos) {
        let repos = repos();
        let app = Arc::new(AppService::new(
            repos.clone(),
            Arc::new(Engine::default()),
            Arc::new(DefaultSplitter),
        ));
        (app, repos)
    }

    #[tokio::test]
    async fn run_sync_stores_and_records_the_first_server_time() {
        let (app, repos) = svc();
        let f = Fake::new(vec![page(
            vec![cs("1", "A", Some("[G]a"), "published")],
            None,
            "2026-01-01T00:00:00Z",
        )]);
        let r = run_sync(&app, &repos.settings, &f, true, 5).await.unwrap();
        assert_eq!(r.added, 1);
        assert!(repos.songs.get(&capo_song_id("1")).unwrap().is_some());
        assert_eq!(
            repos.settings.get(KEY_LAST_SYNC).unwrap().as_deref(),
            Some("2026-01-01T00:00:00Z")
        );
    }

    #[tokio::test]
    async fn run_sync_unauthorized_keeps_songs_and_cursor() {
        let (app, repos) = svc();
        let f = Fake::new(vec![page(
            vec![cs("1", "A", Some("[G]a"), "published")],
            None,
            "2026-01-01T00:00:00Z",
        )]);
        run_sync(&app, &repos.settings, &f, true, 5).await.unwrap();
        let f = Fake::new(vec![Err(CapoError::Unauthorized)]);
        let e = run_sync(&app, &repos.settings, &f, false, 6)
            .await
            .unwrap_err();
        assert_eq!(e.code, "capo_unauthorized");
        assert!(repos.songs.get(&capo_song_id("1")).unwrap().is_some());
        assert_eq!(
            repos.settings.get(KEY_LAST_SYNC).unwrap().as_deref(),
            Some("2026-01-01T00:00:00Z")
        );
    }

    #[tokio::test]
    async fn run_sync_network_error_writes_no_cursor() {
        let (app, repos) = svc();
        let f = Fake::new(vec![Err(CapoError::Network("down".into()))]);
        let e = run_sync(&app, &repos.settings, &f, true, 5)
            .await
            .unwrap_err();
        assert_eq!(e.code, "capo_network");
        assert_eq!(repos.settings.get(KEY_LAST_SYNC).unwrap(), None);
    }

    #[tokio::test]
    async fn run_sync_in_worship_mode_is_locked_and_silent() {
        let (app, repos) = svc();
        app.dispatch(
            &ClientCtx::local_operator(),
            None,
            Command::ServiceMode { on: true },
        );
        // No pages queued: any request would panic ("unexpected extra request").
        let f = Fake::new(vec![]);
        let e = run_sync(&app, &repos.settings, &f, true, 5)
            .await
            .unwrap_err();
        assert_eq!(e.code, "locked");
        assert!(f.calls.lock().unwrap().is_empty());
        assert_eq!(repos.settings.get(KEY_LAST_SYNC).unwrap(), None);
    }

    #[tokio::test]
    async fn an_incremental_sync_writes_only_what_changed_since_the_cursor() {
        let (app, repos) = svc();
        // Two hours ahead of UTC, to the half second: the margin rewinds it to 23:55:00.500Z.
        repos
            .settings
            .set(KEY_LAST_SYNC, "2026-01-01T02:00:00.500+02:00")
            .unwrap();
        repos.settings.set(KEY_IMPORTER, IMPORTER_VERSION).unwrap();
        let songs = vec![
            published("old", "2025-12-31T23:55:00.000Z", "a"),
            published("new", "2025-12-31T23:55:00.500Z", "b"),
        ];
        let f = Fake::new(vec![
            page(songs.clone(), None, "2026-02-01T00:00:00Z"),
            page(songs, None, "2026-03-01T00:00:00Z"),
        ]);
        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(report.added, 1);
        let report = run_sync(&app, &repos.settings, &f, true, 5).await.unwrap();
        assert_eq!(
            (report.added, report.updated),
            (1, 1),
            "a full run takes all"
        );
        // The stored cursor is the first page's server_time, unchanged.
        assert_eq!(
            repos.settings.get(KEY_LAST_SYNC).unwrap().as_deref(),
            Some("2026-03-01T00:00:00Z")
        );
    }

    #[tokio::test]
    async fn run_sync_unparseable_stored_cursor_falls_back_to_a_full_sync() {
        let (app, repos) = svc();
        repos.settings.set(KEY_LAST_SYNC, "garbage").unwrap();
        let f = Fake::new(vec![page(vec![], None, "2026-02-01T00:00:00Z")]);
        run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(f.calls.lock().unwrap()[0].0, None);
        assert_eq!(
            repos.settings.get(KEY_LAST_SYNC).unwrap().as_deref(),
            Some("2026-02-01T00:00:00Z")
        );
    }

    #[test]
    fn store_reports_warnings_with_the_song_title() {
        let r = repos();
        let songs = [cs("1", "A", Some("[G]a\n{repeat: X}"), "published")];
        let report = store_songs(&r, &songs, 10);
        assert_eq!(report.added, 1);
        assert_eq!(report.warnings[0].0, "A");
    }

    #[tokio::test]
    async fn run_sync_refetches_everything_once_after_an_importer_change() {
        let (app, repos) = svc();
        repos
            .settings
            .set(KEY_LAST_SYNC, "2026-01-01T00:00:00Z")
            .unwrap();
        let song = with_parts(cs("1", "A", None, "published"));
        let f = Fake::new(vec![
            page(vec![song], None, "2026-02-01T00:00:00Z"),
            page(
                vec![with_parts(cs("1", "A", None, "published"))],
                None,
                "2026-03-01T00:00:00Z",
            ),
        ]);
        run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(
            repos.settings.get(KEY_IMPORTER).unwrap().as_deref(),
            Some(IMPORTER_VERSION)
        );
        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(report.updated, 0, "incremental from then on");
    }

    fn with_parts(mut song: CapoSong) -> CapoSong {
        song.sections = vec![hollyshow_songs::CapoSection {
            name: "Coro".into(),
            kind: "chorus".into(),
            lyrics: "parte".into(),
        }];
        song
    }

    fn lyrics(repos: &Repos, id: &str) -> String {
        let song = repos.songs.get(&capo_song_id(id)).unwrap().unwrap();
        song.sections[0].lyrics.clone()
    }

    #[tokio::test]
    async fn a_capo_without_parts_yet_is_re_read_once_it_sends_them() {
        let (app, repos) = svc();
        repos
            .settings
            .set(KEY_LAST_SYNC, "2026-03-01T00:00:00Z")
            .unwrap();
        repos.settings.set(KEY_IMPORTER, "4").unwrap();
        // Unchanged in Capo since the last sync: the song keeps its stamp throughout.
        let old = cs("1", "A", Some("entera"), "published");
        store_songs(&repos, std::slice::from_ref(&old), 1);
        let mut mine = repos.songs.get(&capo_song_id("1")).unwrap().unwrap();
        mine.sections[0].lyrics = "editada aqui".into();
        repos.songs.save(&mine).unwrap();
        let f = Fake::new(vec![
            page(vec![old.clone()], None, "2026-04-01T00:00:00Z"),
            page(vec![with_parts(old.clone())], None, "2026-05-01T00:00:00Z"),
            page(vec![with_parts(old.clone())], None, "2026-06-01T00:00:00Z"),
        ]);

        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!((report.added, report.updated), (0, 0));
        assert_eq!(
            lyrics(&repos, "1"),
            "editada aqui",
            "nothing changed in Capo"
        );
        assert_eq!(
            repos.settings.get(KEY_IMPORTER).unwrap().as_deref(),
            Some("4")
        );

        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(report.updated, 1);
        assert_eq!(lyrics(&repos, "1"), "parte");
        assert_eq!(
            repos.settings.get(KEY_IMPORTER).unwrap().as_deref(),
            Some(IMPORTER_VERSION)
        );

        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(report.updated, 0, "incremental from then on");
    }

    #[tokio::test]
    async fn while_waiting_for_parts_what_changed_in_capo_still_arrives() {
        let (app, repos) = svc();
        repos
            .settings
            .set(KEY_LAST_SYNC, "2026-01-01T00:00:00Z")
            .unwrap();
        repos.settings.set(KEY_IMPORTER, "4").unwrap();
        // Stamped 2026-01-02: after the last sync.
        let f = Fake::new(vec![page(
            vec![cs("1", "A", Some("nueva"), "published")],
            None,
            "2026-04-01T00:00:00Z",
        )]);
        let report = run_sync(&app, &repos.settings, &f, false, 5).await.unwrap();
        assert_eq!(report.added, 1);
    }

    #[test]
    fn config_json_never_carries_the_token() {
        let v = serde_json::to_value(CapoConfig {
            url: Some("https://x".into()),
            connected: true,
            last_sync: None,
        })
        .unwrap();
        assert!(v.get("token").is_none());
        assert_eq!(v["connected"], true);
    }

    #[test]
    fn missing_credentials_are_not_connected() {
        let r = repos();
        assert_eq!(
            saved_credentials(&*r.settings).unwrap_err().code,
            "capo_not_connected"
        );
        r.settings.set(KEY_URL, "https://x").unwrap();
        assert!(saved_credentials(&*r.settings).is_err());
    }
}
