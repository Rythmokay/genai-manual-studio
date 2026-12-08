//! Tool-using agent loop, execution traces, and built-in starter tools.

pub mod agent;
pub mod tools;

pub use agent::{Agent, AgentRunResult, ToolTrace};
pub use tools::{default_tool_registry, CalculatorTool, CurrentTimeTool};
