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
    pub bpm: f64,
    /// Goes up each time a section starts again (a loop).
    pub pass: u32,
    /// Where in `sections` the player goes next (the same one when it loops). Absent from a
    /// player that cannot tell.
    #[serde(default)]
    pub next_index: Option<u32>,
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
            let of_kind: Vec<_> = song.sections.iter().filter(|s| s.kind == kind).collect();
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
        for section in json["sections"].as_array_mut().unwrap() {
            section.as_object_mut().unwrap().remove("capoSection");
        }
        let state: PlaybackState = serde_json::from_value(json).unwrap();
        assert_eq!(state.next_index, None);
        assert!(state.sections.iter().all(|s| s.capo_section.is_none()));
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
