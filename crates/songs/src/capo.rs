//! Maps a song exported by Capo (`GET /api/v1/songs`) to a HollyShow [`Song`]. Pure: no network.
//! Capo sends a song already split into parts (`sections`, `order`), which are taken as they are:
//! Capo is the only reader of its own format. A song without them has its `lyrics` column, which is
//! ChordPro text, read by [`ChordProImporter`]. Capo's metadata (title, artist, key, bpm, tags) is
//! applied to either.

use crate::{ChordProImporter, ImportError};
use hollyshow_core::{Arrangement, ArrangementId, Section, SectionId, SectionKind, Song, SongId};
use serde::Deserialize;

pub const CAPO_TAG: &str = "capo";

#[derive(Debug, Clone, Deserialize)]
pub struct CapoSong {
    pub id: String,
    pub title: String,
    pub artist: Option<String>,
    pub key: Option<String>,
    pub bpm: Option<i64>,
    pub lyrics: Option<String>,
    /// Capo no longer exports it: a song it sends is one to import.
    #[serde(default = "published")]
    pub status: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub updated_at: String,
    /// The song's parts, each once. Empty from a Capo that does not split songs yet.
    #[serde(default)]
    pub sections: Vec<CapoSection>,
    /// Part names in the order they are sung, repeats already unrolled.
    #[serde(default)]
    pub order: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CapoSection {
    /// Unique within the song (`Coro`, `Coro 2`): what other apps remember a part by.
    pub name: String,
    #[serde(default)]
    pub kind: String,
    /// The words only; empty for an instrumental part.
    #[serde(default)]
    pub lyrics: String,
}

fn published() -> String {
    "published".into()
}

/// The line without its written chords: `None` when nothing sung is left.
fn without_chords(line: &str) -> Option<String> {
    let clean = line.replace('\u{200b}', " ");
    // Parenthesised groups that hold only chords go; `(recibe)` and other notes stay.
    let mut words = String::new();
    let mut rest = clean.as_str();
    let mut removed = false;
    while let Some(open) = rest.find('(') {
        let group = &rest[open + 1..];
        match group.find(')') {
            Some(close) if only_chords(&group[..close]) => {
                words.push_str(&rest[..open]);
                rest = &group[close + 1..];
                removed = true;
            }
            _ => {
                words.push_str(&rest[..=open]);
                rest = group;
            }
        }
    }
    words.push_str(rest);
    if only_chords(&words) || (removed && words.trim().is_empty()) {
        return None;
    }
    Some(if removed {
        words.split_whitespace().collect::<Vec<_>>().join(" ")
    } else {
        line.to_string()
    })
}

/// At least one chord and nothing else but bar lines and dashes.
fn only_chords(text: &str) -> bool {
    let mut words = text
        .split_whitespace()
        .map(|w| w.trim_matches(['.', ',', ':', '|', '-']))
        .filter(|w| !w.is_empty())
        .peekable();
    words.peek().is_some() && words.all(is_chord)
}

/// `C`, `F#m7`, `E11+`, `A7M(9)`, `Eb7(4/9)`, `D/F#`.
fn is_chord(word: &str) -> bool {
    fn note(s: &str) -> Option<&str> {
        let rest = s.strip_prefix(['A', 'B', 'C', 'D', 'E', 'F', 'G'])?;
        Some(rest.strip_prefix(['#', 'b']).unwrap_or(rest))
    }
    let Some(mut rest) = note(word) else {
        return false;
    };
    while !rest.is_empty() {
        if let Some(bass) = rest.strip_prefix('/') {
            // A bass note ends the chord; `4/9` inside parentheses goes on.
            if let Some(after) = note(bass) {
                return after.is_empty();
            }
            rest = bass;
            continue;
        }
        let quality = ["maj", "min", "sus", "dim", "aug", "add", "m", "M", "°", "º"]
            .iter()
            .find_map(|q| rest.strip_prefix(q));
        rest = match quality {
            Some(after) => after,
            None => match rest.strip_prefix(|c: char| c.is_ascii_digit() || "+-#b()".contains(c)) {
                Some(after) => after,
                None => return false,
            },
        };
    }
    true
}

pub fn capo_song_id(capo_id: &str) -> SongId {
    SongId::new(format!("capo:{capo_id}"))
}

/// Where Capo's parts and its order disagree: what would be missing on the screen.
fn part_warnings(c: &CapoSong) -> Vec<String> {
    let mut warnings: Vec<String> = Vec::new();
    let mut add = |w: String| {
        if !warnings.contains(&w) {
            warnings.push(w);
        }
    };
    for (i, part) in c.sections.iter().enumerate() {
        let first = c.sections[..i].iter().find(|p| p.name == part.name);
        if first.is_some_and(|f| f.lyrics.trim() != part.lyrics.trim()) {
            add(format!(
                "hay dos partes «{}» con distinta letra: se usa la primera",
                part.name
            ));
        }
    }
    for name in &c.order {
        if !c.sections.iter().any(|p| p.name == *name) {
            add(format!("el orden pide «{name}», que no existe"));
        }
    }
    if !c.order.is_empty() {
        for part in &c.sections {
            if !c.order.contains(&part.name) {
                add(format!("«{}» no está en el orden", part.name));
            }
        }
    }
    warnings
}

/// A song with only the content filled in: the caller adds Capo's metadata.
fn from_parts(c: &CapoSong) -> Song {
    let mut sections: Vec<Section> = Vec::new();
    for part in &c.sections {
        // Names are unique by contract; a second one could never be told apart.
        if sections.iter().any(|s| s.label == part.name) {
            continue;
        }
        let lyrics = part.lyrics.trim();
        sections.push(Section {
            id: part_id(&part.name),
            kind: part_kind(&part.kind),
            label: part.name.clone(),
            // A slide of its own, so the previous part's words do not stay up.
            lyrics: if lyrics.is_empty() {
                "Instrumental".into()
            } else {
                lyrics.into()
            },
            translation: None,
        });
    }
    let sequence: Vec<SectionId> = c
        .order
        .iter()
        .filter(|name| sections.iter().any(|s| s.label == **name))
        .map(|name| part_id(name))
        .collect();
    let arrangements = if sequence.is_empty() {
        Vec::new()
    } else {
        vec![Arrangement {
            id: ArrangementId::new("capo"),
            name: "Capo".into(),
            sequence,
        }]
    };
    Song {
        id: capo_song_id(&c.id),
        title: String::new(),
        alt_title: None,
        author: None,
        copyright: None,
        ccli: None,
        key: None,
        bpm: None,
        tags: Vec::new(),
        theme_id: None,
        sections,
        arrangements,
        created_at: 0,
        updated_at: 0,
    }
}

fn part_id(name: &str) -> SectionId {
    SectionId::new(format!("p:{name}"))
}

fn part_kind(kind: &str) -> SectionKind {
    match kind {
        "intro" => SectionKind::Intro,
        "verse" => SectionKind::Verse,
        "preChorus" => SectionKind::PreChorus,
        "chorus" => SectionKind::Chorus,
        "bridge" => SectionKind::Bridge,
        "interlude" => SectionKind::Interlude,
        "tag" => SectionKind::Tag,
        "outro" => SectionKind::Outro,
        _ => SectionKind::Other,
    }
}

fn from_chordpro(c: &CapoSong, updated_at_ms: i64) -> Result<(Song, Vec<String>), ImportError> {
    let body = c
        .lyrics
        .as_deref()
        .map(|l| l.trim_start_matches('\u{feff}'))
        .filter(|l| !l.trim().is_empty())
        .ok_or_else(|| ImportError::Malformed("la cancion no tiene letra".into()))?;

    let (songs, warnings) = ChordProImporter {
        now_ms: Some(updated_at_ms),
    }
    .import_with_warnings(body)?;
    let mut song = songs
        .into_iter()
        .next()
        .ok_or_else(|| ImportError::Malformed("no se encontro ninguna cancion".into()))?;
    // Capo strips `[C]` chords only: written ones (`( C G F )`, chord lines) stay in the words.
    for section in &mut song.sections {
        section.lyrics = section
            .lyrics
            .lines()
            .filter_map(without_chords)
            .collect::<Vec<_>>()
            .join("\n");
    }
    song.sections.retain(|s| !s.lyrics.trim().is_empty());
    if song.sections.is_empty() {
        return Err(ImportError::Malformed("la cancion no tiene letra".into()));
    }
    Ok((song, warnings))
}

/// Returns the song and what the importer could not honour.
pub fn song_from_capo(
    c: &CapoSong,
    updated_at_ms: i64,
) -> Result<(Song, Vec<String>), ImportError> {
    let title = c.title.trim();
    if title.is_empty() {
        return Err(ImportError::Malformed("la cancion no tiene titulo".into()));
    }
    let (mut song, warnings) = if c.sections.is_empty() {
        from_chordpro(c, updated_at_ms)?
    } else {
        (from_parts(c), part_warnings(c))
    };

    song.id = capo_song_id(&c.id);
    song.title = title.to_string();
    song.author = c
        .artist
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    song.key = c
        .key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    song.bpm = c
        .bpm
        .and_then(|b| u16::try_from(b).ok())
        .filter(|b| (20..=400).contains(b));
    song.tags = c
        .tags
        .iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();
    if !song.tags.iter().any(|t| t == CAPO_TAG) {
        song.tags.push(CAPO_TAG.to_string());
    }
    song.created_at = updated_at_ms;
    song.updated_at = updated_at_ms;
    Ok((song, warnings))
}

#[cfg(test)]
mod tests {
    use super::*;
    use hollyshow_core::SectionKind;

    fn song(c: &CapoSong, updated_at_ms: i64) -> Result<Song, ImportError> {
        song_from_capo(c, updated_at_ms).map(|(song, _)| song)
    }

    fn capo(id: &str, title: &str, lyrics: Option<&str>) -> CapoSong {
        CapoSong {
            id: id.into(),
            title: title.into(),
            artist: Some("Hillsong".into()),
            key: Some("G".into()),
            bpm: Some(72),
            lyrics: lyrics.map(String::from),
            status: "published".into(),
            tags: vec!["worship".into()],
            updated_at: "2026-01-02T03:04:05Z".into(),
            sections: vec![],
            order: vec![],
        }
    }

    fn part(name: &str, kind: &str, lyrics: &str) -> CapoSection {
        CapoSection {
            name: name.into(),
            kind: kind.into(),
            lyrics: lyrics.into(),
        }
    }

    #[test]
    fn what_the_parts_and_the_order_do_not_agree_on_is_reported() {
        let mut c = capo("p", "Partes", None);
        c.sections = vec![
            part("Coro", "chorus", "la"),
            part("Coro", "chorus", "otra"),
            part("Puente", "bridge", "le"),
        ];
        c.order = ["Coro", "Final", "Coro", "Final"]
            .map(String::from)
            .to_vec();
        let (_, warnings) = song_from_capo(&c, 1).unwrap();
        assert_eq!(
            warnings,
            [
                "hay dos partes «Coro» con distinta letra: se usa la primera",
                "el orden pide «Final», que no existe",
                "«Puente» no está en el orden",
            ]
        );
    }

    #[test]
    fn capo_parts_are_used_as_sent() {
        let mut c = capo("p", "Partes", Some("[G]nada que ver"));
        c.sections = vec![
            part("Intro", "intro", ""),
            part("Coro", "chorus", "la"),
            part("Pre-coro", "preChorus", "le"),
        ];
        c.order = ["Intro", "Coro", "Pre-coro", "Coro"]
            .map(String::from)
            .to_vec();
        let s = song(&c, 1).unwrap();
        let got: Vec<_> = s
            .sections
            .iter()
            .map(|x| (x.id.as_str(), x.label.as_str(), x.kind, x.lyrics.as_str()))
            .collect();
        assert_eq!(
            got,
            [
                ("p:Intro", "Intro", SectionKind::Intro, "Instrumental"),
                ("p:Coro", "Coro", SectionKind::Chorus, "la"),
                ("p:Pre-coro", "Pre-coro", SectionKind::PreChorus, "le"),
            ]
        );
        assert_eq!(played(&s), ["Intro", "Coro", "Pre-coro", "Coro"]);
        assert_eq!(s.arrangements[0].id.as_str(), "capo");
        assert_eq!(s.title, "Partes");
        assert_eq!(s.key.as_deref(), Some("G"));
        assert!(s.tags.contains(&CAPO_TAG.to_string()));
        assert_eq!(s.updated_at, 1);
    }

    fn played(s: &Song) -> Vec<&str> {
        s.ordered_sections(None)
            .iter()
            .map(|x| x.label.as_str())
            .collect()
    }

    #[test]
    fn an_order_that_names_nothing_falls_back_to_the_written_one() {
        let mut c = capo("p", "Partes", Some("x"));
        c.sections = vec![part("Coro", "chorus", "la"), part("Raro", "nuevo", "lo")];
        c.order = vec!["Otro".into()];
        let s = song(&c, 1).unwrap();
        assert_eq!(played(&s), ["Coro", "Raro"]);
        assert_eq!(s.sections[1].kind, SectionKind::Other);
        assert!(s.arrangements.is_empty());

        // No order at all, and one that only partly names what was sent.
        c.order = vec![];
        assert_eq!(played(&song(&c, 1).unwrap()), ["Coro", "Raro"]);
        c.order = vec!["Raro".into(), "Otro".into()];
        assert_eq!(played(&song(&c, 1).unwrap()), ["Raro"]);
    }

    #[test]
    fn parts_import_without_lyrics_and_their_words_are_not_cleaned_up() {
        let mut c = capo("p", "Partes", None);
        // Capo is the only reader of its own format: what it sends is what is sung.
        c.sections = vec![
            part("Coro", "chorus", "A\n(C)"),
            part("Coro", "chorus", "otra"),
        ];
        let s = song(&c, 1).unwrap();
        assert_eq!(s.sections.len(), 1, "names identify a part");
        assert_eq!(s.sections[0].lyrics, "A\n(C)");
    }

    #[test]
    fn the_answer_capo_sends_is_read() {
        let c: CapoSong = serde_json::from_str(
            r#"{"id":"a","title":"Santo","artist":null,"updated_at":"2026-12-29T00:00:00Z",
                "sections":[{"name":"Intro","kind":"intro","lyrics":"","flags":["piano"]}],
                "order":["Intro"]}"#,
        )
        .unwrap();
        assert_eq!(song(&c, 1).unwrap().sections[0].lyrics, "Instrumental");
    }

    const BODY: &str = "{start_of_verse}\n[G]Sublime [D]gracia\n[Em]del Señor\n{end_of_verse}\n\n{start_of_chorus}\n[C]Cuán grande [G]es Él\n{end_of_chorus}\n";

    #[test]
    fn maps_metadata_and_stable_id() {
        let s = song(
            &capo("abc", "Sublime gracia", Some(BODY)),
            1_700_000_000_000,
        )
        .unwrap();
        assert_eq!(s.id, capo_song_id("abc"));
        assert_eq!(s.id.to_string(), "capo:abc");
        assert_eq!(s.title, "Sublime gracia");
        assert_eq!(s.author.as_deref(), Some("Hillsong"));
        assert_eq!(s.key.as_deref(), Some("G"));
        assert_eq!(s.bpm, Some(72));
        assert!(s.tags.contains(&"worship".to_string()));
        assert!(s.tags.contains(&CAPO_TAG.to_string()));
        assert_eq!(s.updated_at, 1_700_000_000_000);
        assert!(s.sections.len() >= 2);
    }

    #[test]
    fn same_title_different_ids_do_not_collide() {
        let a = song(&capo("a", "Amén", Some(BODY)), 1).unwrap();
        let b = song(&capo("b", "Amén", Some(BODY)), 1).unwrap();
        assert_ne!(a.id, b.id);
    }

    #[test]
    fn plain_blank_line_separated_lyrics_still_import() {
        let s = song(&capo("p", "Plano", Some("[G]uno dos\n\n[D]tres cuatro")), 1).unwrap();
        assert_eq!(s.sections.len(), 2);
    }

    #[test]
    fn missing_or_blank_lyrics_is_an_error() {
        assert!(song(&capo("n", "Nada", None), 1).is_err());
        assert!(song(&capo("w", "Blanco", Some("  \n\t ")), 1).is_err());
    }

    #[test]
    fn blank_title_is_an_error() {
        assert!(song(&capo("t", "   ", Some(BODY)), 1).is_err());
    }

    #[test]
    fn invalid_bpm_is_dropped_not_fatal() {
        let mut c = capo("b", "Bpm", Some(BODY));
        c.bpm = Some(-5);
        assert_eq!(song(&c, 1).unwrap().bpm, None);
        c.bpm = Some(1_000_000);
        assert_eq!(song(&c, 1).unwrap().bpm, None);
    }

    #[test]
    fn strips_a_leading_bom() {
        let s = song(&capo("bom", "Bom", Some("\u{feff}[G]hola")), 1).unwrap();
        assert!(!s.sections[0].lyrics.starts_with('\u{feff}'));
    }

    #[test]
    fn chord_leftovers_and_empty_sections_are_not_slides() {
        let c = CapoSong {
            id: "x".into(),
            title: "Prueba".into(),
            artist: None,
            key: None,
            bpm: None,
            lyrics: Some(
                "{start_of_verse: Intro}\n\n{end_of_verse}\n{start_of_verse: Verso 1}\n  C Bm7 D\nUna linea cantada\n   D\nA ti me rindo\n{end_of_verse}\n"
                    .into(),
            ),
            status: "published".into(),
            tags: vec![],
            updated_at: "2026-01-01T00:00:00Z".into(),
            sections: vec![],
            order: vec![],
        };
        let song = song(&c, 1).expect("imports");
        assert_eq!(song.sections.len(), 1, "{:?}", song.sections);
        assert_eq!(
            song.sections[0].lyrics.trim(),
            "Una linea cantada\nA ti me rindo"
        );
    }

    #[test]
    fn written_chords_are_removed_but_words_and_notes_stay() {
        for chords in [
            "( C  G  F )",
            "( E  E11+  E )",
            "( Cm7  Bb/D ) Eb            Gm",
            "A7M(9)",
            "D          G9  Eb7(4/9)",
            "G.    A.           D",
            "\u{200b}                 Em        C",
            "C | G | Am F",
        ] {
            assert_eq!(without_chords(chords), None, "{chords:?}");
        }
        assert_eq!(
            without_chords("A ti me rindo ( C  G  F )").as_deref(),
            Some("A ti me rindo")
        );
        for words in [
            "Precioso Hijo de Dios (recibe)",
            "A Dios sea la gloria",
            "Declaro hoy, que sano soy (Redoble x 5)",
            "Da, da, da",
            "",
        ] {
            assert_eq!(without_chords(words).as_deref(), Some(words));
        }
    }
}
