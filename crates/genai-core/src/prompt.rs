//! Lightweight, deterministic prompt templating.

use std::collections::HashMap;

use crate::error::{GenAiError, Result};

/// Reusable prompt template supporting `{{variable}}` placeholders.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PromptTemplate {
    template: String,
}

impl PromptTemplate {
    /// Wraps a raw template string.
    pub fn new(template: impl Into<String>) -> Self {
        Self {
            template: template.into(),
        }
    }

    /// Renders the template by substituting `{{key}}` placeholders with provided values.
    ///
    /// Returns an error if any `{{key}}` placeholder remains unresolved.
    pub fn render(&self, vars: &HashMap<&str, &str>) -> Result<String> {
        let mut rendered = self.template.clone();
        for (key, value) in vars {
            let needle = format!("{{{{{key}}}}}");
            rendered = rendered.replace(&needle, value);
        }

        if let Some(start) = rendered.find("{{") {
            if let Some(end_offset) = rendered[start + 2..].find("}}") {
                let missing = &rendered[start + 2..start + 2 + end_offset];
                return Err(GenAiError::InvalidInput(format!(
                    "missing prompt template variable '{missing}'"
                )));
            }
        }

        Ok(rendered)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_placeholders_and_detects_missing_vars() {
        let tpl = PromptTemplate::new("Answer about {{topic}} using context:\n{{context}}");
        let vars = HashMap::from([("topic", "Rust"), ("context", "Zero-cost abstractions")]);
        let ok = tpl.render(&vars).expect("should render");
        assert!(ok.contains("Rust"));
        assert!(ok.contains("Zero-cost abstractions"));

        let incomplete = HashMap::from([("topic", "Rust")]);
        assert!(tpl.render(&incomplete).is_err());
    }
}
