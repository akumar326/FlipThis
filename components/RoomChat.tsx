'use client';
import { useEffect, useRef, useState } from 'react';
import { SLOT_BY_ID, PHASE_LABELS } from '@/lib/config';
import { CHAT_HISTORY_LIMIT, CHAT_MAX_LENGTH, chatIsOpen, chatMessages, crewFor, type ChatAuthor } from '@/lib/chat';
import type { RoomStore } from '@/lib/store';
import type { ChatMessage, RoomState } from '@/lib/types';

type Tab = 'room' | 'crew';

/** Floating, frosted chat in the bottom-right corner: global room chat plus a private crew tab. */
export function ChatDock({ room, store, author }: { room: RoomState; store: RoomStore; author: ChatAuthor }) {
  const members = author === 'host' ? undefined : crewFor(room, author);
  const crewId = members?.join('-');
  const roomOpen = chatIsOpen(room.phase);
  const tabs: Tab[] = [...(roomOpen ? ['room' as const] : []), ...(crewId ? ['crew' as const] : [])];
  const [expanded, setExpanded] = useState(false);
  const [chosen, setChosen] = useState<Tab>('room');
  const tab: Tab | undefined = tabs.includes(chosen) ? chosen : tabs[0];
  const roomMessages = chatMessages(room);
  const crewMessages = Object.values((crewId && room.crewChats?.[crewId]?.chat) || {}).sort((a, b) => a.sequence - b.sequence);
  const [seen, setSeen] = useState<Record<Tab, number>>(() => ({ room: room.chatSequence || 0, crew: room.crewChats?.[crewId || '']?.chatSequence || 0 }));
  const unread = (messages: ChatMessage[], t: Tab) => messages.filter(m => m.sequence > seen[t] && m.author !== author).length;
  const unreadRoom = roomOpen ? unread(roomMessages, 'room') : 0;
  const unreadCrew = crewId ? unread(crewMessages, 'crew') : 0;
  const visible = tab === 'crew' ? crewMessages : roomMessages;
  const latestSequence = visible.length ? visible[visible.length - 1].sequence : 0;

  useEffect(() => {
    if (expanded && tab && latestSequence > seen[tab]) setSeen(current => ({ ...current, [tab]: latestSequence }));
  }, [expanded, tab, latestSequence]);
  // Each new phase starts with the chat minimized so it never covers that phase's controls.
  useEffect(() => { setExpanded(false); }, [room.phase]);

  if (!tab) return null;
  const total = unreadRoom + unreadCrew;
  if (!expanded) return <button type="button" className="chat-launcher frost" onClick={() => setExpanded(true)} aria-label={`Open chat${total ? `, ${total} unread` : ''}`}>
    <span aria-hidden="true">💬</span> Chat{total > 0 && <span className="chat-badge">{total}</span>}
  </button>;

  return <section className="chat-dock frost" aria-label="Chat">
    <header className="chat-dock-head">
      <div className="row" role="tablist" aria-label="Chat rooms" style={{ gap: 6 }}>
        {tabs.map(t => <button key={t} type="button" role="tab" aria-selected={tab === t} className="chat-tab" onClick={() => setChosen(t)}>
          {t === 'room' ? 'Room' : 'Your crew'}{(t === 'room' ? unreadRoom : unreadCrew) > 0 && tab !== t && <span className="chat-badge">{t === 'room' ? unreadRoom : unreadCrew}</span>}
        </button>)}
      </div>
      <button type="button" className="chat-close" onClick={() => setExpanded(false)} aria-label="Minimize chat">–</button>
    </header>
    <ChatChannel key={tab} room={room} store={store} author={author} messages={visible} crewId={tab === 'crew' ? crewId : undefined}
      note={tab === 'crew' ? `Private to ${members!.map(id => room.players[id]?.name).join(', ')}.` : room.phase === 'lobby' ? 'Meet the room. Everyone in this battle can read this.' : 'Talk about the flips. Everyone in this battle can read this.'} />
  </section>;
}

function ChatChannel({ room, store, author, messages, crewId, note }: { room: RoomState; store: RoomStore; author: ChatAuthor; messages: ChatMessage[]; crewId?: string; note: string }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const atBottom = useRef(true);
  const busy = useRef(false);
  const prefix = crewId ? 'crew' : 'room';
  const last = messages.length ? messages[messages.length - 1].sequence : 0;

  useEffect(() => { if (atBottom.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [last]);
  useEffect(() => { input.current?.focus(); }, []);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current || !draft.trim()) return;
    busy.current = true; setSending(true); setError('');
    try {
      await store.sendChat(author, draft, room.battle?.id || 'legacy', crewId);
      setDraft('');
      atBottom.current = true; setAwayFromBottom(false);
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent. Please try again.');
    } finally {
      busy.current = false; setSending(false);
      requestAnimationFrame(() => input.current?.focus());
    }
  }

  return <>
    <p className="hint chat-note">{note}</p>
    <div ref={log} className="chat-log" role="log" aria-label={crewId ? 'Crew conversation' : 'Room conversation'} aria-live="polite" aria-relevant="additions text" tabIndex={0}
      onScroll={() => {
        const element = log.current;
        if (!element) return;
        atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
        setAwayFromBottom(!atBottom.current);
      }}>
      {!messages.length && <p className="hint chat-empty">No messages yet.</p>}
      {messages.length >= CHAT_HISTORY_LIMIT && <p className="hint">Showing the latest {CHAT_HISTORY_LIMIT} messages.</p>}
      {messages.map(message => <article key={message.id} className="chat-message" data-mine={message.author === author}>
        <div className="row chat-message-head">
          <span className="dot" style={{ background: message.author === 'host' ? 'var(--ink)' : SLOT_BY_ID[message.author].color }} />
          <strong>{message.name}</strong>
          {message.bot && <span className="hint">demo bot</span>}
          <span className="hint">{PHASE_LABELS[message.phase]}</span>
        </div>
        <p className="feedback-text">{message.text}</p>
      </article>)}
    </div>
    {awayFromBottom && <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
      atBottom.current = true; setAwayFromBottom(false);
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
    }}>Jump to latest</button>}
    <form ref={form} className="chat-form" onSubmit={send}>
      <label className="sr-only" htmlFor={`${prefix}-chat-message`}>{crewId ? 'Message your crew' : 'Your message'}</label>
      <textarea ref={input} id={`${prefix}-chat-message`} className="comment-input" rows={2} maxLength={CHAT_MAX_LENGTH} value={draft} disabled={sending}
        placeholder="Write a message… (Enter to send)"
        onChange={e => { setDraft(e.target.value); setError(''); }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); form.current?.requestSubmit(); }
        }} />
      <button type="submit" className="btn btn-primary btn-sm" disabled={sending || !draft.trim()}>{sending ? '…' : 'Send'}</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
  </>;
}
