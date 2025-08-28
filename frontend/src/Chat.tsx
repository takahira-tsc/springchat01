import { useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import './Chat.css';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
}

export function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMessage.trim() || isLoading) return;

    const userMessage: Message = { id: `user-${Date.now()}`, sender: 'user', text: currentMessage };
    setMessages(prev => [...prev, userMessage]);
    setCurrentMessage('');
    setIsLoading(true);

    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) {
        throw new Error("Not authenticated");
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ message: userMessage.text })
      });

      if (!response.ok) {
        throw new Error(`API call failed with status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Failed to get response reader");
      }

      const aiResponseId = `ai-${Date.now()}`;
      setMessages(prev => [...prev, { id: aiResponseId, sender: 'ai', text: '' }]);

      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        // SSE sends data in the format "data: <json>\n\n"
        // We need to parse this to get the actual message.
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        for (const line of lines) {
            if (line.startsWith('data:')) {
                const data = line.substring(5).trim();
                setMessages(prev => prev.map(msg =>
                    msg.id === aiResponseId ? { ...msg, text: msg.text + data } : msg
                ));
            }
        }
      }
    } catch (error) {
      console.error("Failed to send message:", error);
      // Clean up the placeholder AI message on error
      setMessages(prev => prev.filter(msg => msg.sender === 'user'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setIsLoading(false);
  };

  return (
    <div className="chat-window">
      <div className="chat-header">
        <h2>AI Chat</h2>
        <button onClick={handleNewChat} className="new-chat-button">New Chat</button>
      </div>
      <div className="message-list">
        {messages.map((msg) => (
          <div key={msg.id} className={`message ${msg.sender}`}>
            <p>{msg.text}</p>
          </div>
        ))}
        {isLoading && messages[messages.length - 1]?.sender === 'user' && (
          <div className="message ai"><p>AI is thinking...</p></div>
        )}
      </div>
      <form className="message-form" onSubmit={handleSendMessage}>
        <input
          type="text"
          value={currentMessage}
          onChange={(e) => setCurrentMessage(e.target.value)}
          placeholder="Type your message..."
          disabled={isLoading}
        />
        <button type="submit" disabled={isLoading}>Send</button>
      </form>
    </div>
  );
}
