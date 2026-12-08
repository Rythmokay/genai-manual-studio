//! Conversation memory abstractions for retaining and bounding chat context.

use std::collections::VecDeque;

use crate::types::{Message, Role};

/// Trait for storing and retrieving conversation history.
pub trait ConversationMemory: Send + Sync {
    /// Appends a message to memory.
    fn push(&mut self, message: Message);

    /// Returns all messages currently retained for context.
    fn messages(&self) -> Vec<Message>;

    /// Clears non-system conversation history.
    fn clear(&mut self);
}

/// Bounded sliding-window memory that preserves an optional system prompt.
#[derive(Debug, Clone)]
pub struct SlidingWindowMemory {
    system_prompt: Option<Message>,
    max_messages: usize,
    history: VecDeque<Message>,
}

impl SlidingWindowMemory {
    /// Creates a new sliding-window memory keeping at most `max_messages` non-system messages.
    pub fn new(max_messages: usize, system_prompt: Option<String>) -> Self {
        Self {
            system_prompt: system_prompt.map(Message::system),
            max_messages: max_messages.max(1),
            history: VecDeque::new(),
        }
    }
}

impl ConversationMemory for SlidingWindowMemory {
    fn push(&mut self, message: Message) {
        if message.role == Role::System {
            self.system_prompt = Some(message);
            return;
        }
        if self.history.len() >= self.max_messages {
            self.history.pop_front();
        }
        self.history.push_back(message);
    }

    fn messages(&self) -> Vec<Message> {
        let mut out =
            Vec::with_capacity(self.history.len() + usize::from(self.system_prompt.is_some()));
        if let Some(sys) = &self.system_prompt {
            out.push(sys.clone());
        }
        out.extend(self.history.iter().cloned());
        out
    }

    fn clear(&mut self) {
        self.history.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sliding_window_preserves_system_and_evicts_oldest() {
        let mut mem = SlidingWindowMemory::new(2, Some("You are helpful.".into()));
        mem.push(Message::user("first"));
        mem.push(Message::assistant("second"));
        mem.push(Message::user("third"));

        let msgs = mem.messages();
        assert_eq!(msgs.len(), 3);
        assert_eq!(msgs[0].role, Role::System);
        assert_eq!(msgs[1].content, "second");
        assert_eq!(msgs[2].content, "third");
    }
}
