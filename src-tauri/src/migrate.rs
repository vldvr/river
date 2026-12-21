use rusty_leveldb::{LdbIterator, Options, DB};
use std::{collections::BTreeMap, fs, path::Path};

// Chromium uses a one-byte string tag followed by Latin-1 or little-endian UTF-16.
fn decode(bytes: &[u8]) -> Result<String, String> {
    match bytes.split_first() {
        Some((1, raw)) => Ok(raw.iter().map(|&b| char::from(b)).collect()),
        Some((0, raw)) if raw.len() % 2 == 0 => {
            let units: Vec<_> = raw.chunks_exact(2).map(|p| u16::from_le_bytes([p[0], p[1]])).collect();
            String::from_utf16(&units).map_err(|_| "Некорректная строка сохранения".into())
        }
        _ => Err("Неизвестный формат сохранения".into()),
    }
}

fn account_field(key: &str) -> Option<&str> {
    if let Some(field) = key.strip_prefix("guest.") { return Some(field); }
    if let Some(scoped) = key.strip_prefix("ss-") {
        let (id, field) = scoped.split_once('.')?;
        if id.len() != 64 || !id.bytes().all(|c| c.is_ascii_hexdigit()) { return None; }
        if let Some((rating, nested)) = field.split_once('.') {
            if rating.len() == 64 && rating.bytes().all(|c| c.is_ascii_hexdigit()) { return Some(nested); }
        }
        Some(field)
    } else {
        Some(key)
    }
}

pub fn read(dir: &Path) -> Result<BTreeMap<String, String>, String> {
    let mut values = BTreeMap::new();
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(values),
        Err(e) => return Err(e.to_string()),
    };
    // LevelDB replays its journal on open. Only let it write inside a private temporary copy.
    let copy = tempfile::tempdir().map_err(|e| e.to_string())?;
    for item in entries {
        let item = item.map_err(|e| e.to_string())?;
        if item.file_type().map_err(|e| e.to_string())?.is_file() && item.file_name() != "LOCK" {
            fs::copy(item.path(), copy.path().join(item.file_name())).map_err(|e| e.to_string())?;
        }
    }
    let mut db = DB::open(copy.path(), Options { create_if_missing: false, paranoid_checks: true, ..Default::default() })
        .map_err(|e| e.to_string())?;
    let prefix = b"_file://\0\x01river.";
    let mut entries = db.new_iter().map_err(|e| e.to_string())?;
    entries.seek(prefix);
    while let Some((key, raw)) = entries.current() {
        let Some(tail) = key.strip_prefix(prefix.as_slice()) else { break };
        if let Ok(key) = std::str::from_utf8(tail) {
            if key == "sevensave.owner" || matches!(account_field(key), Some("profile" | "settings" | "snapshot" | "lastConfig" | "seenVersion")) {
                let value = decode(&raw)?;
                if key != "sevensave.owner" {
                    serde_json::from_str::<serde_json::Value>(&value).map_err(|_| "Не удалось прочитать данные игры".to_string())?;
                }
                values.insert(format!("river.{key}"), value);
            }
        }
        entries.advance();
    }
    Ok(values)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn imports_profiles_without_changing_original() {
        let dir = tempfile::tempdir().unwrap();
        let id = "a".repeat(64);
        let scoped = format!("ss-{id}.profile");
        let nested = format!("ss-{id}.{}.settings", "b".repeat(64));
        {
            let mut db = DB::open(dir.path(), Options::default()).unwrap();
            for key in ["profile", "snapshot", "guest.profile", &scoped, &nested, "relay", "ss-invalid.profile"] {
                db.put(format!("_file://\0\x01river.{key}").as_bytes(), b"\x01{}").unwrap();
            }
            db.put(b"_file://\0\x01river.sevensave.owner",format!("\x01{id}").as_bytes()).unwrap();
            db.flush().unwrap();
        }
        let result=read(dir.path()).unwrap();
        assert_eq!(result.len(),6);
        assert_eq!(result["river.sevensave.owner"],id);
        assert_eq!(result[&format!("river.{nested}")],"{}");
        assert_eq!(result,read(dir.path()).unwrap());
    }
}
