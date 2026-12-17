import { useEffect, useRef } from 'react';
import type { Todo } from '../api';
import type { AgentNode, Item } from '../transcript';
import { groupTurns, type Turn } from '../group';
import { PlanCard } from './PlanCard';
import { AnswerBlock, RewoundRow, SkillLoadedRow, CompactedDivider, ExploreRow, NoticeRow, TasksCard, ThinkingRow, TurnFooter, UserBlock } from './blocks';
import { AgentsProvider, ToolOrAgent } from './Agents';

/** The latest task list written during a turn, if any. */
function turnTodos(turn: Turn): Todo[] | null {
  let todos: Todo[] | null = null;
  for (const b of turn.blocks) {
    if (b.kind === 'item' && b.item.kind === 'tool' && b.item.display?.kind === 'todos') todos = b.item.display.todos;
  }
  return todos && todos.length ? todos : null;
}

export function Conversation({ items, running, empty, sessionId = null, pendingIds = [], agents = {}, agentOrder = [] }: {
  items: Item[]; running: boolean; empty: React.ReactNode; sessionId?: string | null; pendingIds?: string[];
  /** Cavalry and Infantry: drawn as cards in place of the tool call that sent them. */
  agents?: Record<string, AgentNode>; agentOrder?: string[];
}) {
  const turns = groupTurns(items);
  // The tool a permission card is waiting on: the last one still running.
  const waitingOn = pendingIds.some((id) => id.startsWith('perm_'))
    ? [...items].reverse().find((it) => it.kind === 'tool' && it.endAt === null)?.key : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Follow new output only while the reader is at the bottom.
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, agents]);

  return (
    <AgentsProvider value={{ agents, order: agentOrder, sessionId }}>
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      <div className="mx-auto flex max-w-[880px] flex-col gap-6 px-8 pt-8 pb-6" aria-live="polite" aria-busy={running}>
        {!items.length && empty}
        {turns.map((turn, i) => {
          const todos = turnTodos(turn);
          const live = running && i === turns.length - 1;
          return (
            <article key={turn.key} className="flex flex-col gap-3">
              {todos && live && <TasksCard todos={todos} live />}
              {turn.user && <UserBlock item={turn.user} />}
              {turn.user?.expanded === 'skill' && <SkillLoadedRow name={turn.user.text.match(/^\/([\w.:-]+)/)?.[1] ?? ''} />}
              {turn.blocks.map((b) => {
                if (b.kind === 'explore') return <ExploreRow key={b.key} tools={b.tools} />;
                const it = b.item;
                switch (it.kind) {
                  case 'thinking': return <ThinkingRow key={b.key} item={it} />;
                  case 'tool': return <ToolOrAgent key={b.key} tool={it} awaiting={it.key === waitingOn} />;
                  case 'assistant': return <AnswerBlock key={b.key} item={it} />;
                  case 'notice': return <NoticeRow key={b.key} item={it} />;
                  case 'compacted': return <CompactedDivider key={b.key} item={it} />;
                  case 'rewound': return <RewoundRow key={b.key} item={it} />;
                  case 'plan': return <PlanCard key={b.key} item={it} sessionId={sessionId} waiting={pendingIds.includes(it.id)} />;
                  case 'footer': return <div key={b.key}>{todos && <div className="mb-3"><TasksCard todos={todos} live={false} /></div>}<TurnFooter item={it} /></div>;
                  default: return null;
                }
              })}
            </article>
          );
        })}
      </div>
    </div>
    </AgentsProvider>
  );
}
