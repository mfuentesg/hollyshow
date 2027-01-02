//! Following an external player (Holly Tracks): the wire types and the pure matching logic. The
//! stateful follower lives in `hollyshow-app`.

use crate::ids::{SectionId, SongId};
use crate::song::{Song, SongSummary};
use crate::state::Slide;
use crate::text::fold;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum PlaybackPhase {
    #[default]
    Stopped,
    Playing,
    Paused,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlaybackSection {
    pub section_id: String,
    pub name: String,
    /// The player's section type: `verse`, `preChorus`, `instrumental`, `song`...
    #[serde(rename = "type")]
    pub kind: String,
    pub start_beat: f64,
    pub length_beats: f64,
    /// The name of the Capo part it plays, when the player knows it.
    #[serde(default)]
    pub capo_section: Option<String>,
}

/// Everything the player is doing, sent on connect and on every change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PlaybackState {
    pub host_id: String,
    pub song_token: String,
    /// Empty when nothing is loaded.
    pub song_id: String,
    pub title: String,
    pub artist: Option<String>,
    pub capo_song_id: Option<String>,
    pub phase: PlaybackPhase,
    pub setlist_index: Option<u32>,
    /// The sections in the order they are played.
    pub sections: Vec<PlaybackSection>,
    pub section_index: Option<u32>,
    pub queued_index: Option<u32>,
    pub beat: f64,
    /// 0 when the player sends none.
    #[serde(default)]
    pub bpm: f64,
    /// Goes up each time a section starts again (a loop).
    pub pass: u32,
    /// Where in `sections` the player goes next (the same one when it loops). Absent from a
    /// player that cannot tell.
    #[serde(default)]
    pub next_index: Option<u32>,
    /// This song's own lead, when it has one: see [`lead_in_ms`].
    #[serde(default)]
    pub lead_ms: Option<u32>,
}

/// A section as it stands in the player's library, with nothing playing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CatalogSection {
    pub section_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub capo_section: Option<String>,
}

/// One song of the player's library; its sections are in the song's order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CatalogSong {
    pub song_id: String,
    pub title: String,
    #[serde(default)]
    pub capo_song_id: Option<String>,
    pub sections: Vec<CatalogSection>,
}

/// A song of the player's library that would not follow as it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct CatalogReview {
    pub tracks_song_id: String,
    pub title: String,
    /// The library song it follows; `None` when there is none.
    pub song_id: Option<SongId>,
    /// The names of the sung sections with no lyrics to show.
    pub parts: Vec<String>,
}

/// Whether the player's section type is one with words.
pub fn is_sung(player_type: &str) -> bool {
    matches!(
        player_type,
        "verse" | "preChorus" | "chorus" | "bridge" | "tag"
    )
}

/// What one of the player's sections shows.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export)]
pub enum SectionLink {
    Section { id: SectionId },
    Hold,
    Clear,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SongLink {
    pub tracks_song_id: String,
    pub song_id: SongId,
    /// Keyed by the player's section id.
    pub sections: BTreeMap<String, SectionLink>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum FollowState {
    #[default]
    Off,
    Following,
    Held,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum FollowProblem {
    Unlinked,
    NotInService,
    UnlinkedSection,
    NeedsReview,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct FollowStatus {
    pub state: FollowState,
    pub connected: bool,
    pub playback: Option<PlaybackState>,
    pub link: Option<SongLink>,
    pub suggested_song: Option<SongId>,
    pub suggested_sections: BTreeMap<String, SectionId>,
    pub problem: Option<FollowProblem>,
    /// A rehearsal is marking when each slide goes up.
    pub marking: bool,
    /// The song being played has rehearsed marks.
    pub marked: bool,
    /// How long before a part its lyrics show; 0 is on the beat.
    pub lead_ms: u32,
}

pub const DEFAULT_LEAD_MS: u32 = 500;
pub const MAX_LEAD_MS: u32 = 3000;

/// How long from this report until the next part's lyrics are due: before it starts by the
/// song's own lead, else by `lead_ms`, both at most [`MAX_LEAD_MS`] and 0 meaning on the beat,
/// but never taking more than half of the part playing. `None` when the player does not say what
/// comes next (never a guess), repeats this part, or gives no time to count with.
pub fn lead_in_ms(playback: &PlaybackState, lead_ms: u32) -> Option<i64> {
    let lead_ms = playback.lead_ms.map_or(lead_ms, |own| own.min(MAX_LEAD_MS));
    let bpm = playback.bpm;
    if lead_ms == 0 || playback.phase != PlaybackPhase::Playing || !(bpm > 0.0 && bpm.is_finite()) {
        return None;
    }
    let (at, next) = (playback.section_index?, playback.next_index?);
    playback.sections.get(next as usize)?;
    let part = playback.sections.get(at as usize)?;
    let ms = |beats: f64| beats / bpm * 60_000.0;
    let left = ms(part.start_beat + part.length_beats - playback.beat);
    if next == at || left.is_nan() || left <= 0.0 {
        return None;
    }
    let lead = f64::from(lead_ms).min(ms(part.length_beats) / 2.0);
    Some((left - lead).round() as i64)
}

/// The beats a rehearsal marked for one of the player's sections.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PartMarks {
    /// How many slides the part had; marks for another count say nothing.
    pub pages: usize,
    /// When each slide goes up, in beats from the start of the part. The first one's may be
    /// negative (before the part) or later than the start.
    pub at: BTreeMap<usize, f64>,
}

/// When each slide of a part goes up, in beats from its start: as rehearsed, else the part's
/// length shared out by how many `letters` each slide has, `lead_beats` early. The first slide is only listed when it
/// was marked to come in after the part starts.
pub fn page_turns(
    length_beats: f64,
    letters: &[usize],
    lead_beats: f64,
    marks: Option<&PartMarks>,
) -> Vec<(usize, f64)> {
    let pages = letters.len();
    let total: usize = letters.iter().sum();
    let marks = marks.filter(|m| m.pages == pages);
    let marked = |page: usize| marks.and_then(|m| m.at.get(&page).copied());
    let mut out = Vec::new();
    let mut last = 0.0_f64;
    if let Some(at) = marked(0).filter(|at| *at > 0.0) {
        out.push((0, at));
        last = at;
    }
    for page in 1..pages {
        // Slides with no letters at all share it evenly.
        let before = match total {
            0 => page as f64 / pages as f64,
            _ => letters[..page].iter().sum::<usize>() as f64 / total as f64,
        };
        let share = length_beats * before - lead_beats;
        last = marked(page).unwrap_or(share).max(last);
        out.push((page, last));
    }
    out
}

/// The library song with the same title; several are told apart by artist. Only a suggestion.
pub fn suggest_song(title: &str, artist: Option<&str>, songs: &[SongSummary]) -> Option<SongId> {
    let title = fold(title);
    let same: Vec<&SongSummary> = songs.iter().filter(|s| fold(&s.title) == title).collect();
    if let [only] = same.as_slice() {
        return Some(only.id.clone());
    }
    let artist = fold(artist?);
    let mut by_artist = same
        .iter()
        .filter(|s| s.author.as_deref().is_some_and(|a| fold(a) == artist));
    match (by_artist.next(), by_artist.next()) {
        (Some(only), None) => Some(only.id.clone()),
        _ => None,
    }
}

fn kind_of(player_type: &str) -> Option<crate::song::SectionKind> {
    use crate::song::SectionKind::*;
    Some(match player_type {
        "intro" => Intro,
        "verse" => Verse,
        "preChorus" => PreChorus,
        "chorus" => Chorus,
        "bridge" => Bridge,
        "instrumental" => Interlude,
        "tag" => Tag,
        "outro" => Outro,
        _ => return None,
    })
}

fn trailing_number(name: &str) -> Option<usize> {
    let name = name.trim_end();
    let stem = name.trim_end_matches(|c: char| c.is_ascii_digit());
    name[stem.len()..].parse().ok().filter(|n| *n > 0)
}

/// The song section with the Capo part's name, whatever its case.
fn capo_part<'a>(section: &PlaybackSection, song: &'a Song) -> Option<&'a SectionId> {
    let name = section.capo_section.as_deref()?.to_lowercase();
    let part = song
        .sections
        .iter()
        .find(|s| s.label.to_lowercase() == name)?;
    Some(&part.id)
}

/// The links the player's Capo part names settle on their own. They outrank a saved link.
pub fn capo_links(sections: &[PlaybackSection], song: &Song) -> BTreeMap<String, SectionLink> {
    sections
        .iter()
        .filter_map(|s| {
            let id = capo_part(s, song)?.clone();
            Some((s.section_id.clone(), SectionLink::Section { id }))
        })
        .collect()
}

/// Pairs each player section with a song section: by Capo part name, else by type and number,
/// then by name.
pub fn suggest_sections(sections: &[PlaybackSection], song: &Song) -> BTreeMap<String, SectionId> {
    let mut out = BTreeMap::new();
    for section in sections {
        if let Some(id) = capo_part(section, song) {
            out.insert(section.section_id.clone(), id.clone());
            continue;
        }
        // `song` is the single block of an import whose sections were never marked.
        if section.kind == "song" {
            continue;
        }
        let name = fold(&section.name);
        let by_kind = kind_of(&section.kind).and_then(|kind| {
            // A sung part has no use for a section without words.
            let sung = is_sung(&section.kind);
            let of_kind: Vec<_> = song
                .sections
                .iter()
                .filter(|s| s.kind == kind && !(sung && s.lyrics.trim().is_empty()))
                .collect();
            match trailing_number(&section.name) {
                Some(n) => of_kind
                    .iter()
                    .find(|s| trailing_number(&s.label) == Some(n))
                    .or_else(|| of_kind.get(n - 1))
                    .copied(),
                None => of_kind.first().copied(),
            }
        });
        let found = by_kind.or_else(|| song.sections.iter().find(|s| fold(&s.label) == name));
        if let Some(s) = found {
            out.insert(section.section_id.clone(), s.id.clone());
        }
    }
    out
}

/// How many times the section linked at `index` was already played before it.
pub fn occurrence(
    sections: &[PlaybackSection],
    links: &BTreeMap<String, SectionLink>,
    index: usize,
) -> usize {
    let Some(link) = sections.get(index).and_then(|s| links.get(&s.section_id)) else {
        return 0;
    };
    sections[..index]
        .iter()
        .filter(|s| links.get(&s.section_id) == Some(link))
        .count()
}

/// The first slide of the `nth` time `section` is played. `ordered` is the item's play order;
/// slide ids are `{section}:{n}`. `nth` stops at the last time.
pub fn target_slide(
    slides: &[Slide],
    ordered: &[SectionId],
    section: &SectionId,
    nth: usize,
) -> Option<usize> {
    let own: Vec<usize> = slides
        .iter()
        .enumerate()
        .filter(|(_, s)| {
            s.id.as_str()
                .rsplit_once(':')
                .is_some_and(|(id, _)| id == section.as_str())
        })
        .map(|(i, _)| i)
        .collect();
    let times = ordered.iter().filter(|id| *id == section).count().max(1);
    let per_time = (own.len() / times).max(1);
    let last = own.len().checked_sub(per_time)?;
    own.get(nth.saturating_mul(per_time).min(last)).copied()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::song::{Section, SectionKind};

    fn player(id: &str, name: &str, kind: &str) -> PlaybackSection {
        PlaybackSection {
            section_id: id.into(),
            name: name.into(),
            kind: kind.into(),
            start_beat: 0.0,
            length_beats: 16.0,
            capo_section: None,
        }
    }

    fn song() -> Song {
        let section = |id: &str, kind, label: &str| Section {
            id: SectionId::new(id),
            kind,
            label: label.into(),
            lyrics: "x".into(),
            translation: None,
        };
        Song {
            id: SongId::new("s"),
            title: "s".into(),
            alt_title: None,
            author: None,
            copyright: None,
            ccli: None,
            key: None,
            bpm: None,
            tags: vec![],
            theme_id: None,
            sections: vec![
                section("v1", SectionKind::Verse, "Verso 1"),
                section("c", SectionKind::Chorus, "Coro"),
                section("v2", SectionKind::Verse, "Verso 2"),
                section("x", SectionKind::Interlude, "Interludio"),
                section("s", SectionKind::Other, "Vamp"),
            ],
            arrangements: vec![],
            created_at: 0,
            updated_at: 0,
        }
    }

    #[test]
    fn sections_are_suggested_by_type_number_and_name() {
        let got = suggest_sections(
            &[
                player("a", "Verse 2", "verse"),
                player("b", "Chorus", "chorus"),
                player("c", "Solo", "instrumental"),
                player("d", "VAMP", "tag"),
                player("e", "Coro", "song"),
            ],
            &song(),
        );
        let got: Vec<(&str, &str)> = got.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        assert_eq!(got, [("a", "v2"), ("b", "c"), ("c", "x"), ("d", "s")]);
    }

    #[test]
    fn a_sung_part_is_not_paired_with_a_section_without_words() {
        let mut song = song();
        let mut solo = song.sections[0].clone();
        solo.id = crate::ids::SectionId::new("solo");
        solo.kind = SectionKind::Bridge;
        solo.label = "Instrumental guitarra".into();
        solo.lyrics = String::new();
        let mut bridge = solo.clone();
        bridge.id = crate::ids::SectionId::new("puente");
        bridge.label = "Puente".into();
        bridge.lyrics = "sopla".into();
        song.sections.retain(|s| s.kind != SectionKind::Bridge);
        song.sections.extend([solo, bridge]);
        let found = suggest_sections(&[player("B", "Bridge", "bridge")], &song);
        assert_eq!(found["B"].as_str(), "puente");
    }

    #[test]
    fn a_capo_part_name_is_suggested_first() {
        let named = |id: &str, kind: &str, capo: &str| PlaybackSection {
            capo_section: Some(capo.into()),
            ..player(id, "Verse 1", kind)
        };
        let sections = [
            named("a", "verse", "CORO"),
            named("b", "song", "Vamp"),
            named("c", "verse", "Puente"),
        ];
        let got = suggest_sections(&sections, &song());
        let got: Vec<(&str, &str)> = got.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        assert_eq!(got, [("a", "c"), ("b", "s"), ("c", "v1")]);
        let links = capo_links(&sections, &song());
        assert_eq!(links.keys().collect::<Vec<_>>(), ["a", "b"]);
    }

    #[test]
    fn a_player_without_the_new_fields_is_still_read() {
        let mut json: serde_json::Value =
            serde_json::from_str(include_str!("../tests/fixtures/playback.json")).unwrap();
        json.as_object_mut().unwrap().remove("nextIndex");
        json.as_object_mut().unwrap().remove("leadMs");
        for section in json["sections"].as_array_mut().unwrap() {
            section.as_object_mut().unwrap().remove("capoSection");
        }
        let state: PlaybackState = serde_json::from_value(json).unwrap();
        assert_eq!((state.next_index, state.lead_ms), (None, None));
        assert!(state.sections.iter().all(|s| s.capo_section.is_none()));
    }

    fn about_to_change(bpm: f64, length_beats: f64) -> PlaybackState {
        let mut state: PlaybackState =
            serde_json::from_str(include_str!("../tests/fixtures/playback.json")).unwrap();
        (state.section_index, state.next_index) = (Some(0), Some(1));
        (state.beat, state.bpm) = (0.0, bpm);
        state.lead_ms = None;
        state.sections[0].length_beats = length_beats;
        state
    }

    #[test]
    fn the_lead_is_timed_from_the_beat_and_the_tempo() {
        let wait = |state: &PlaybackState| lead_in_ms(state, 1500);
        let state = about_to_change(60.0, 16.0);
        assert_eq!(wait(&state), Some(14_500));
        assert_eq!(lead_in_ms(&state, 0), None, "off");
        // A part shorter than twice the lead keeps its first half.
        assert_eq!(wait(&about_to_change(60.0, 2.0)), Some(1000));
        // Told late, it is due at once.
        let mut late = state.clone();
        late.beat = 15.5;
        assert_eq!(wait(&late), Some(-1000));
        late.beat = 16.0;
        assert_eq!(wait(&late), None, "the part is over");
        for bpm in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(wait(&about_to_change(bpm, 16.0)), None, "{bpm}");
        }
        for (at, next) in [
            (None, Some(1)),
            (Some(0), None),
            (Some(0), Some(0)),
            (Some(0), Some(9)),
            (Some(9), Some(0)),
        ] {
            let mut other = state.clone();
            (other.section_index, other.next_index) = (at, next);
            assert_eq!(wait(&other), None, "{at:?} {next:?}");
        }
        let mut paused = state.clone();
        paused.phase = PlaybackPhase::Paused;
        assert_eq!(wait(&paused), None);
    }

    #[test]
    fn the_songs_own_lead_wins_over_the_setting() {
        let mut state = about_to_change(60.0, 16.0);
        state.lead_ms = Some(2500);
        assert_eq!(lead_in_ms(&state, 1500), Some(13_500));
        assert_eq!(
            lead_in_ms(&state, 0),
            Some(13_500),
            "even with the setting off"
        );
        state.lead_ms = Some(90_000);
        assert_eq!(lead_in_ms(&state, 1500), Some(13_000), "at most 3 s");
        state.lead_ms = Some(0);
        assert_eq!(lead_in_ms(&state, 1500), None, "on the beat");
    }

    #[test]
    fn a_player_that_sends_no_tempo_is_still_read() {
        let mut json: serde_json::Value =
            serde_json::from_str(include_str!("../tests/fixtures/playback.json")).unwrap();
        json.as_object_mut().unwrap().remove("bpm");
        let state: PlaybackState = serde_json::from_value(json).unwrap();
        assert_eq!(state.bpm, 0.0);
    }

    #[test]
    fn a_song_is_suggested_only_when_unambiguous() {
        let summary = |id: &str, author: &str| SongSummary {
            id: SongId::new(id),
            title: "Santo".into(),
            author: Some(author.into()),
            key: None,
            snippet: None,
        };
        let two = [summary("1", "Ana"), summary("2", "Beto")];
        assert_eq!(
            suggest_song("SANTO", None, &two[..1]),
            Some(SongId::new("1"))
        );
        assert_eq!(
            suggest_song("Santo", Some("beto"), &two),
            Some(SongId::new("2"))
        );
        assert_eq!(suggest_song("Santo", Some("Caro"), &two), None);
        assert_eq!(suggest_song("Santo", None, &two), None);
    }

    #[test]
    fn the_matching_time_of_a_repeated_section_is_chosen() {
        let ids: Vec<SectionId> = ["c", "v1", "c", "c"].map(SectionId::new).to_vec();
        let slides: Vec<Slide> = ["c", "c", "v1", "v1", "c", "c", "c", "c"]
            .iter()
            .enumerate()
            .map(|(i, s)| Slide::blank(format!("{s}:{i}")))
            .collect();
        let c = SectionId::new("c");
        let at = |n| target_slide(&slides, &ids, &c, n);
        assert_eq!([at(0), at(1), at(9)], [Some(0), Some(4), Some(6)]);
        assert_eq!(target_slide(&slides, &ids, &SectionId::new("b"), 0), None);

        let sections = [
            player("A", "Chorus", "chorus"),
            player("B", "Verse", "verse"),
            player("A", "Chorus", "chorus"),
        ];
        let links = BTreeMap::from([("A".to_owned(), SectionLink::Section { id: c })]);
        assert_eq!(occurrence(&sections, &links, 2), 1);
        assert_eq!(occurrence(&sections, &links, 9), 0);
    }

    #[test]
    fn the_playback_fixture_round_trips() {
        let text = include_str!("../tests/fixtures/playback.json");
        let state: PlaybackState = serde_json::from_str(text).unwrap();
        let json: serde_json::Value = serde_json::from_str(text).unwrap();
        assert_eq!(serde_json::to_value(state).unwrap(), json);
    }
}
