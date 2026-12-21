import TranscriptTools from './TranscriptTools.jsx';

// Read-only transcript kept for existing imports. Removed messages show as placeholders.
export default function Transcript({ messages, activeId, onSelect, autoScroll = false }) {
  return <TranscriptTools messages={messages} activeId={activeId} onSelect={onSelect} autoScroll={autoScroll} showTools={false} />;
}
