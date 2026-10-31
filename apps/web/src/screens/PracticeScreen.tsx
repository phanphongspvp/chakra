import { ConversationPanel } from './ConversationPanel';

export function PracticeScreen({ initialConversationId }: { initialConversationId: string | null }) {
  return (
    <div className="screen">
      <ConversationPanel initialConversationId={initialConversationId} />
    </div>
  );
}
