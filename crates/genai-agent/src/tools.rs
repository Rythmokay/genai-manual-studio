//! Built-in starter tools demonstrating schema definition and validation.

use async_trait::async_trait;
use chrono::Utc;
use genai_core::{GenAiError, Result, Tool, ToolRegistry};
use serde::Deserialize;
use serde_json::{json, Value};

/// Performs basic arithmetic (`add`, `sub`, `mul`, `div`) safely.
pub struct CalculatorTool;

#[derive(Deserialize)]
struct CalcArgs {
    op: String,
    a: f64,
    b: f64,
}

#[async_trait]
impl Tool for CalculatorTool {
    fn name(&self) -> &'static str {
        "calculator"
    }

    fn description(&self) -> &'static str {
        "Evaluates basic arithmetic operations (add, sub, mul, div) on two numbers."
    }

    fn parameters_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "op": {
                    "type": "string",
                    "enum": ["add", "sub", "mul", "div"],
                    "description": "Arithmetic operation to perform"
                },
                "a": { "type": "number", "description": "Left operand" },
                "b": { "type": "number", "description": "Right operand" }
            },
            "required": ["op", "a", "b"],
            "additionalProperties": false
        })
    }

    async fn execute(&self, args: Value) -> Result<String> {
        let parsed: CalcArgs =
            serde_json::from_value(args).map_err(|e| GenAiError::ToolExecution {
                tool_name: self.name().into(),
                message: e.to_string(),
            })?;

        let result = match parsed.op.as_str() {
            "add" => parsed.a + parsed.b,
            "sub" => parsed.a - parsed.b,
            "mul" => parsed.a * parsed.b,
            "div" => {
                if parsed.b == 0.0 {
                    return Err(GenAiError::ToolExecution {
                        tool_name: self.name().into(),
                        message: "division by zero".into(),
                    });
                }
                parsed.a / parsed.b
            }
            other => {
                return Err(GenAiError::ToolExecution {
                    tool_name: self.name().into(),
                    message: format!("unsupported operation '{other}'"),
                });
            }
        };

        Ok(json!({ "result": result }).to_string())
    }
}

/// Returns the current UTC timestamp in RFC 3339 format.
pub struct CurrentTimeTool;

#[async_trait]
impl Tool for CurrentTimeTool {
    fn name(&self) -> &'static str {
        "current_utc_time"
    }

    fn description(&self) -> &'static str {
        "Returns the current UTC date and time in RFC 3339 format."
    }

    fn parameters_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {},
            "additionalProperties": false
        })
    }

    async fn execute(&self, _args: Value) -> Result<String> {
        Ok(json!({ "utc": Utc::now().to_rfc3339() }).to_string())
    }
}

/// Builds a [`ToolRegistry`] pre-populated with safe default tools.
pub fn default_tool_registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    registry.register(CalculatorTool);
    registry.register(CurrentTimeTool);
    registry
}
