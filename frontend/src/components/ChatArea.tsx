import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github-dark.css';
import { terminalStore } from '../stores/TerminalStore';

const ChatArea = observer(() => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalStore.messages.length, terminalStore.busy]);

  const send = () => {
    const prompt = input.trim();
    if (!prompt || terminalStore.busy) return;
    setInput('');
    terminalStore.sendInput(prompt);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="chat-area">
      <div className="chat-messages">
        {terminalStore.messages.length === 0 && !terminalStore.busy && (
          <div className="chat-empty">
            <div className="chat-empty-icon">
              <svg width="48" height="48" viewBox="0 0 46 46" fill="none">
                <path d="M22.997 4C12.507 4 4 12.507 4 23s8.507 19 18.997 19C33.49 42 42 33.493 42 23S33.49 4 22.997 4zm8.577 21.808-8.07 4.663a1.04 1.04 0 0 1-1.044 0l-8.07-4.663A1.044 1.044 0 0 1 13.866 24V14.674c0-.38.204-.731.524-.921l8.07-4.663a1.04 1.04 0 0 1 1.044 0l8.07 4.663c.32.19.524.541.524.921V24c0 .38-.204.731-.524.921z" fill="rgba(217,119,6,0.4)"/>
              </svg>
            </div>
            <p>Claude Code'a bir şeyler sorun</p>
          </div>
        )}

        {terminalStore.messages.map(msg => (
          <div key={msg.id} className={`msg msg-${msg.role}`}>
            {msg.role === 'user' ? (
              <div className="msg-bubble user-bubble">{msg.content}</div>
            ) : (
              <div className="msg-bubble assistant-bubble">
                <div className="msg-avatar">
                  <svg width="16" height="16" viewBox="0 0 46 46" fill="none">
                    <path d="M22.997 4C12.507 4 4 12.507 4 23s8.507 19 18.997 19C33.49 42 42 33.493 42 23S33.49 4 22.997 4zm8.577 21.808-8.07 4.663a1.04 1.04 0 0 1-1.044 0l-8.07-4.663A1.044 1.044 0 0 1 13.866 24V14.674c0-.38.204-.731.524-.921l8.07-4.663a1.04 1.04 0 0 1 1.044 0l8.07 4.663c.32.19.524.541.524.921V24c0 .38-.204.731-.524.921z" fill="white"/>
                  </svg>
                </div>
                <div className="msg-content">
                  <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                    {msg.content}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </div>
        ))}

        {terminalStore.busy && terminalStore.messages.at(-1)?.role !== 'assistant' && (
          <div className="msg msg-assistant">
            <div className="msg-bubble assistant-bubble">
              <div className="msg-avatar">✦</div>
              <div className="typing-dots"><span/><span/><span/></div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-bar">
        <div className="chat-input-wrap">
          <textarea
            ref={textRef}
            className="chat-input"
            placeholder="Claude'a bir şeyler yazın… (Enter: gönder, Shift+Enter: yeni satır)"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={onKey}
            rows={1}
            disabled={!terminalStore.isConnected}
          />
          <button
            className="chat-send-btn"
            onClick={send}
            disabled={!input.trim() || terminalStore.busy || !terminalStore.isConnected}
            aria-label="Gönder"
          >
            {terminalStore.busy ? (
              <span className="spinner-sm"/>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
});

export default ChatArea;
