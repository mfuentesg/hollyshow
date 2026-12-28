//! Maps a song exported by Capo (`GET /api/v1/songs`) to a HollyShow [`Song`]. Pure: no network.
//! Capo's `lyrics` column is ChordPro text, so the body goes through [`ChordProImporter`] and
//! Capo's own metadata (title, artist, key, bpm, tags) is applied on top.

use crate::{ChordProImporter, ImportError};
use hollyshow_core::{Song, SongId};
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

/// Returns the song and what the importer could not honour.
pub fn song_from_capo(
    c: &CapoSong,
    updated_at_ms: i64,
) -> Result<(Song, Vec<String>), ImportError> {
    let title = c.title.trim();
    if title.is_empty() {
        return Err(ImportError::Malformed("la cancion no tiene titulo".into()));
    }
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
        }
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
