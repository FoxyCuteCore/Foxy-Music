use std::sync::LazyLock;

use regex::{Captures, Regex};

/// Keep punctuation (including apostrophes inside words) and capitalize each word.
pub fn collection_name(value: &str) -> String {
    static WORD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*").unwrap()
    });
    let lower = value.trim().to_lowercase();
    WORD.replace_all(&lower, |caps: &Captures| {
        let mut word = caps[0].chars();
        let mut initial = word.next().unwrap().to_uppercase();
        let mut result = String::from(initial.next().unwrap());
        result.extend(initial.flat_map(char::to_lowercase));
        result.push_str(word.as_str());
        result
    })
    .into_owned()
}

pub fn collection_key(value: &str) -> String {
    value.to_lowercase().to_uppercase()
}
