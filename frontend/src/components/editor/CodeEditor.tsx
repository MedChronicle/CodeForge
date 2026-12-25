import { useEffect, useId, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { Check, Copy, Maximize2, Minimize2, Play, RotateCcw, WrapText } from 'lucide-react';
import { usePreferencesStore } from '../../store/preferencesStore';

const monacoLanguages: Record<string, string> = {
  python: 'python', cpp: 'cpp', java: 'java', javascript: 'javascript', go: 'go', csharp: 'csharp', kotlin: 'kotlin',
};

const button =
  'flex items-center gap-1 rounded-lg p-2 text-xs text-slate-400 transition hover:bg-white/[.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet';

export interface CodeEditorProps {
  templates: Record<string, string>;
  /** Fires on edits, and when the shown code changes (load, language switch, reset). */
  onChange?: (value: string) => void;
  /** Adds a Run button and the Ctrl/Cmd+Enter shortcut. */
  onRun?: (code: string, language: string) => void;
  /** A unique id such as the problem id. Drafts are saved across reloads when set. */
  storageKey?: string;
}

// Storage can be blocked or full, so every access is guarded.
function readDraft(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function writeDraft(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // The draft stays in memory for this session.
  }
}

/** Short fingerprint so unsaved drafts from different problems never mix. */
function hash(text: string) {
  let result = 0;
  for (let i = 0; i < text.length; i++) result = (Math.imul(result, 31) + text.charCodeAt(i)) | 0;
  return String(result);
}

export function CodeEditor({ templates, onChange, onRun, storageKey }: CodeEditorProps) {
  const preferred = usePreferencesStore((state) => state.language);
  // Highlight the language of the code actually shown.
  const language = templates[preferred] !== undefined ? preferred : Object.keys(templates)[0] ?? 'python';
  const template = templates[language] ?? '';
  const draftKey = `algoforge:draft:${storageKey ?? hash(template)}:${language}`;

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const code = drafts[draftKey] ?? (storageKey ? readDraft(draftKey) : undefined) ?? template;

  const [wordWrap, setWordWrap] = useState(true);
  const [fontSize, setFontSize] = useState(13);
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const instanceId = useId();

  // Refs keep Monaco's long-lived callbacks pointing at the latest values.
  const latest = useRef({ onChange, onRun, language });
  latest.current = { onChange, onRun, language };

  useEffect(() => {
    latest.current.onChange?.(code);
    // Only when the document changes; typing is reported by the editor itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, template]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [fullscreen]);

  const update = (value: string) => {
    setDrafts((all) => ({ ...all, [draftKey]: value }));
    if (storageKey) writeDraft(draftKey, value);
    onChange?.(value);
  };

  // Ctrl/Cmd+Z in the editor undoes a reset.
  const reset = () => {
    update(template);
    if (storageKey) writeDraft(draftKey, null);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleMount: OnMount = (editor, monaco) => {
    editor.addAction({
      id: 'algoforge.run',
      label: 'Run code',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: (instance) => latest.current.onRun?.(instance.getValue(), latest.current.language),
    });
  };

  return (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) setFullscreen(false);
      }}
      className={`flex flex-col overflow-hidden border border-white/[.08] bg-[#0b0e1a] ${
        fullscreen ? 'fixed inset-0 z-50' : 'rounded-2xl'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[.08] px-3 py-1.5">
        <span className="text-xs uppercase tracking-widest text-slate-500">{language}</span>
        <div className="flex items-center gap-1">
          <button type="button" className={button} aria-label="Decrease font size" disabled={fontSize <= 11} onClick={() => setFontSize((size) => size - 1)}>A−</button>
          <button type="button" className={button} aria-label="Increase font size" disabled={fontSize >= 22} onClick={() => setFontSize((size) => size + 1)}>A+</button>
          <button type="button" className={button} aria-label="Toggle word wrap" title="Word wrap" aria-pressed={wordWrap} onClick={() => setWordWrap((on) => !on)}>
            <WrapText size={15} className={wordWrap ? 'text-violet' : ''} />
          </button>
          <button type="button" className={button} aria-label="Reset to template" title="Reset" disabled={code === template} onClick={reset}>
            <RotateCcw size={15} />
          </button>
          <button type="button" className={button} aria-label={copied ? 'Copied' : 'Copy code'} title="Copy" onClick={() => void copy()}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
          </button>
          <button type="button" className={button} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title="Full screen" onClick={() => setFullscreen((on) => !on)}>
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          {onRun && (
            <button type="button" className="flex items-center gap-1 rounded-lg bg-violet px-3 py-1.5 text-xs font-semibold text-white" title="Ctrl / ⌘ + Enter" onClick={() => onRun(code, language)}>
              <Play size={13} /> Run
            </button>
          )}
        </div>
      </div>

      <div className={fullscreen ? 'min-h-0 flex-1' : 'h-[360px]'}>
        <Editor
          height="100%"
          theme="vs-dark"
          path={encodeURIComponent(`${instanceId}-${draftKey}`)}
          language={monacoLanguages[language] ?? 'plaintext'}
          value={code}
          onChange={(value) => update(value ?? '')}
          onMount={handleMount}
          loading={<span className="text-xs text-slate-500">Loading editor…</span>}
          options={{
            minimap: { enabled: false },
            fontSize,
            padding: { top: 16, bottom: 16 },
            smoothScrolling: true,
            wordWrap: wordWrap ? 'on' : 'off',
            scrollBeyondLastLine: false,
            automaticLayout: true,
          }}
        />
      </div>
    </div>
  );
}
