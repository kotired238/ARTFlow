import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { filterCommands, type Command } from "../lib/commands";

interface Props {
  commands: Command[];
  onClose: () => void;
}

export function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);
  const activeIndex = Math.min(active, Math.max(0, results.length - 1));
  const activeCommand = results[activeIndex];

  useEffect(() => () => {
    if (opener?.isConnected) opener.focus();
  }, [opener]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(activeCommand);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
      <div className="animate-fade-in absolute inset-0 bg-slate-900/40" onClick={onClose} data-testid="palette-backdrop" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="animate-fade-in relative w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-slate-200"
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeCommand ? `${listId}-${activeCommand.id}` : undefined}
          aria-label="Search commands"
          placeholder="Type a command or search…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="w-full border-b border-slate-200 px-4 py-3 text-sm outline-none placeholder:text-slate-400"
        />
        <ul ref={listRef} id={listId} role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto py-1">
          {results.map((command, index) => (
            <li
              key={command.id}
              id={`${listId}-${command.id}`}
              data-index={index}
              role="option"
              aria-selected={index === activeIndex}
              onMouseEnter={() => setActive(index)}
              onClick={() => run(command)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-sm ${
                index === activeIndex ? "bg-indigo-50 text-indigo-900" : "text-slate-700"
              }`}
            >
              <span className="truncate">{command.label}</span>
              <span className="flex shrink-0 items-center gap-2 text-[11px] text-slate-400">
                {command.hint && <kbd className="rounded border border-slate-200 px-1 font-sans">{command.hint}</kbd>}
                <span>{command.group}</span>
              </span>
            </li>
          ))}
          {results.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-400">No matching commands</li>}
        </ul>
        <footer className="flex gap-4 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
          <span>↑↓ navigate</span>
          <span>↵ run</span>
          <span>esc close</span>
          <span className="ml-auto">J/K select · E edit · C create</span>
        </footer>
      </div>
    </div>
  );
}
