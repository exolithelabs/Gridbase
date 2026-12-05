use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ColumnKind {
    Text,
    /// Long-form text. Called "note" before schema version 2.
    #[serde(alias = "note")]
    Description,
    Number,
    Checkbox,
    Select,
    MultiSelect,
    Date,
    Url,
    File,
}

impl ColumnKind {
    pub fn as_str(self) -> &'static str {
        match self {
            ColumnKind::Text => "text",
            ColumnKind::Description => "description",
            ColumnKind::Number => "number",
            ColumnKind::Checkbox => "checkbox",
            ColumnKind::Select => "select",
            ColumnKind::MultiSelect => "multi_select",
            ColumnKind::Date => "date",
            ColumnKind::Url => "url",
            ColumnKind::File => "file",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "text" => ColumnKind::Text,
            "description" | "note" => ColumnKind::Description,
            "number" => ColumnKind::Number,
            "checkbox" => ColumnKind::Checkbox,
            "select" => ColumnKind::Select,
            "multi_select" => ColumnKind::MultiSelect,
            "date" => ColumnKind::Date,
            "url" => ColumnKind::Url,
            "file" => ColumnKind::File,
            _ => return None,
        })
    }

    pub fn has_options(self) -> bool {
        matches!(self, ColumnKind::Select | ColumnKind::MultiSelect)
    }

    pub fn default_width(self) -> i64 {
        match self {
            ColumnKind::Text | ColumnKind::Url | ColumnKind::MultiSelect | ColumnKind::File => 220,
            ColumnKind::Description => 280,
            ColumnKind::Checkbox => 120,
            _ => 170,
        }
    }
}

/// Metadata for one file in a `file` cell. The bytes live on disk under the
/// `attachments/` folder next to the database; `path` and `thumb` are relative
/// to the database's directory.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Attachment {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub size: u64,
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumb: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SelectOption {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    pub id: i64,
    pub table_id: i64,
    pub name: String,
    pub kind: ColumnKind,
    pub position: f64,
    pub width: i64,
    pub options: Vec<SelectOption>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableMeta {
    pub id: i64,
    pub name: String,
    pub icon: Option<String>,
    pub view: ViewQuery,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sort {
    pub column_id: i64,
    pub desc: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Filter {
    #[serde(default)]
    pub id: String,
    pub column_id: i64,
    pub op: String,
    #[serde(default)]
    pub value: Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ViewQuery {
    pub sorts: Vec<Sort>,
    pub filters: Vec<Filter>,
    pub search: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Row {
    pub id: i64,
    /// Keyed by column id (as a string, since JSON object keys are strings).
    pub cells: Map<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RowPage {
    pub rows: Vec<Row>,
    pub total: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellUpdate {
    pub row_id: i64,
    pub column_id: i64,
    pub value: Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextUpdate {
    pub row_id: i64,
    pub column_id: i64,
    pub text: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct ColumnPatch {
    pub name: Option<String>,
    pub width: Option<i64>,
    pub options: Option<Vec<SelectOption>>,
}
