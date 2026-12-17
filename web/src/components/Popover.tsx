// The list over the composer for "/" and "@" (06, 07, 19). The textarea keeps focus and drives it
// with the arrow keys; the rows can also be clicked.
import { useEffect, useRef } from 'react';
import { CornerDownLeft, FileText, Folder, Sparkles, SquareSlash } from 'lucide-react';

export interface PopoverItem { key: string; name: string; kind: 'command' | 'skill' | 'file' | 'folder'; description?: string; right?: string }

const ICON = { command: SquareSlash, skill: Sparkles, file: FileText, folder: Folder };

export function Popover({ title, items, active, hint, onPick, onHover, below = false }: {
  title: string; items: PopoverItem[]; active: number; hint: string; onPick: (it: PopoverItem) => void; onHover: (i: number) => void;
  /** Open under the composer (the home screen, where it sits mid-page). */
  below?: boolean;
}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' }); }, [active]);
  return (
    <div className={`absolute inset-x-0 ${below ? 'top-full mt-2' : 'bottom-full mb-2'} z-20 overflow-hidden rounded-card border border-border bg-surface shadow-composer`}>
      <p className="border-b border-border px-4 py-2 text-[12px] font-medium text-muted">{title}</p>
      <ul ref={list} role="listbox" aria-label={title} className="max-h-72 overflow-y-auto p-1.5">
        {items.slice(0, 50).map((it, i) => {
          const Icon = ICON[it.kind];
          return (
            <li key={it.key} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); onPick(it); }} onMouseEnter={() => onHover(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-control px-3 py-2 ${i === active ? 'bg-gold-tint' : ''}`}>
              <Icon size={15} className={`shrink-0 ${it.kind === 'skill' ? 'text-gold-text' : 'text-muted'}`} />
              <span className="shrink-0 font-mono text-[13.5px] font-medium text-text">{it.name}</span>
              {it.description && <span className="min-w-0 flex-1 truncate text-[13.5px] text-muted">{it.description}</span>}
              {!it.description && <span className="flex-1" />}
              {it.right && <span className="shrink-0 text-[12px] text-faint">{it.right}</span>}
              {i === active && <CornerDownLeft size={13} className="shrink-0 text-faint" />}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border bg-bg px-4 py-1.5 text-[12px] text-faint">{hint}</p>
    </div>
  );
}
