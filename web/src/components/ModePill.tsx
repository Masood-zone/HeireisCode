// The mode pill and its menu. Shift+Tab in the composer cycles Auto → Manual → Plan (as in the CLI);
// UltraCode is only reachable from this menu, after a confirmation.
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, TriangleAlert } from 'lucide-react';
import type { Mode } from '../api';

export const MODES: Mode[] = ['auto', 'manual', 'plan', 'ultracode'];
export const CYCLE: Mode[] = ['auto', 'manual', 'plan'];
export const nextMode = (m: Mode): Mode => CYCLE[(CYCLE.indexOf(m) + 1) % CYCLE.length];

// The same words as MODE_INFO in src/permissions.js.
export const MODE_INFO: Record<Mode, { label: string; pill: string; info: string; dot: string; tone: string }> = {
  auto: { label: 'Auto', pill: 'Auto', info: 'Safe actions run on their own; risky commands ask first.', dot: 'bg-success', tone: 'border-border bg-sidebar text-text' },
  manual: { label: 'Manual', pill: 'Manual', info: 'Every action asks first, reads included.', dot: 'bg-gold', tone: 'border-border bg-sidebar text-text' },
  plan: { label: 'Plan', pill: 'Plan · read-only', info: 'Read-only: explore and write a plan; nothing changes until you approve it.', dot: 'bg-plan', tone: 'border-plan/30 bg-plan-tint text-plan' },
  ultracode: { label: 'UltraCode', pill: 'UltraCode', info: 'Nothing asks; any path, .env files and risky commands allowed.', dot: 'bg-danger', tone: 'border-danger/30 bg-danger-tint text-danger' },
};

export function ModePill({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [active, setActive] = useState(MODES.indexOf(mode));
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => { if (open) { setActive(MODES.indexOf(mode)); setTimeout(() => items.current[MODES.indexOf(mode)]?.focus()); } }, [open, mode]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const choose = (m: Mode) => {
    setOpen(false);
    if (m === 'ultracode' && mode !== 'ultracode') { setConfirm(true); return; }
    onChange(m);
    button.current?.focus();
  };

  const info = MODE_INFO[mode];
  return (
    <div ref={wrap} className="relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} title="Permission mode (Shift+Tab to switch)"
        onClick={() => setOpen(!open)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium ${info.tone}`}>
        <span className={`h-2 w-2 rounded-full ${info.dot}`} />{info.pill}<ChevronDown size={13} className="opacity-60" />
      </button>
      {open && (
        <div role="menu" aria-label="Permission mode"
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); setOpen(false); button.current?.focus(); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const n = (active + (e.key === 'ArrowDown' ? 1 : MODES.length - 1)) % MODES.length;
              setActive(n); items.current[n]?.focus();
            }
          }}
          className="absolute bottom-full left-0 z-20 mb-2 w-[340px] rounded-card border border-border bg-surface p-1.5 shadow-composer">
          {MODES.map((m, i) => (
            <button key={m} ref={(el) => { items.current[i] = el; }} role="menuitemradio" aria-checked={m === mode} type="button"
              onClick={() => choose(m)} onFocus={() => setActive(i)}
              className={`flex w-full items-start gap-3 rounded-control px-3 py-2.5 text-left outline-none ${i === active ? 'bg-gold-tint' : ''}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${MODE_INFO[m].dot}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">{MODE_INFO[m].label}</span>
                <span className="block text-[12.5px] leading-snug text-muted">{MODE_INFO[m].info}</span>
              </span>
              {m === mode && <Check size={15} className="mt-1 shrink-0 text-gold-text" />}
            </button>
          ))}
          <p className="border-t border-border px-3 pt-2 pb-1 text-[12px] text-faint">Shift+Tab in the message box switches Auto → Manual → Plan</p>
        </div>
      )}
      {confirm && <UltraConfirm onCancel={() => { setConfirm(false); button.current?.focus(); }} onConfirm={() => { setConfirm(false); onChange('ultracode'); button.current?.focus(); }} />}
    </div>
  );
}

function UltraConfirm({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancel.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-text/20 p-6"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="ultra-title" aria-describedby="ultra-body"
        className="w-full max-w-md rounded-card border border-border bg-surface p-6 shadow-composer">
        <h2 id="ultra-title" className="flex items-center gap-2.5 font-display text-[18px] font-semibold">
          <TriangleAlert size={19} className="text-danger" />Turn on UltraCode?
        </h2>
        <p id="ultra-body" className="mt-3 text-[14px] text-muted">
          Nothing will ask for approval. HeireisCode can run any command, change files outside this project and read
          <span className="font-mono"> .env</span> files. Use it only in a project you can restore.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancel} type="button" onClick={onCancel} className="rounded-control border border-border px-4 py-2 text-[14px] font-medium hover:bg-sidebar">Cancel</button>
          <button type="button" onClick={onConfirm} className="rounded-control bg-danger px-4 py-2 text-[14px] font-medium text-surface">Turn on UltraCode</button>
        </div>
      </div>
    </div>
  );
}
