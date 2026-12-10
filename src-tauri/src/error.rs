use serde::{Serialize, Serializer};

/// Unified error type returned by every Tauri command.
///
/// Errors are serialized to plain strings so the frontend can display them directly.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Network error: {0}")]
    Net(#[from] reqwest::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Tag error: {0}")]
    Tag(String),
    #[error("{0}")]
    Msg(String),
}

impl AppError {
    pub fn msg(message: impl Into<String>) -> Self {
        AppError::Msg(message.into())
    }
}

impl From<lofty::error::FileParseError> for AppError {
    fn from(e: lofty::error::FileParseError) -> Self {
        AppError::Tag(e.to_string())
    }
}

impl From<lofty::error::FileEncodingError> for AppError {
    fn from(e: lofty::error::FileEncodingError) -> Self {
        AppError::Tag(e.to_string())
    }
}

impl From<tauri::Error> for AppError {
    fn from(e: tauri::Error) -> Self {
        AppError::Msg(e.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
