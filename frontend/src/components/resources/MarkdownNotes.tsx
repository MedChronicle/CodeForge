'use client';

import { memo, useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import type { PluggableList } from 'unified';

// remark-rehype already prefixes footnote ids, so a second prefix from the
// sanitizer would break footnote links. Revisit this if you ever add rehype-raw.
const schema = { ...defaultSchema, clobberPrefix: '' };

const remarkPlugins: PluggableList = [remarkGfm];
// Order matters: sanitize first, so the highlighter's classes are not stripped.
const rehypePlugins: PluggableList = [[rehypeSanitize, schema], rehypeHighlight];

type CopyStatus = 'idle' | 'copied' | 'failed';

const copyLabels: Record<CopyStatus, string> = {
  idle: 'Copy',
  copied: 'Copied!',
  failed: 'Copy failed',
};

function CodeBlock({ node, children, ...props }: ComponentPropsWithoutRef<'pre'> & ExtraProps) {
  const preRef = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState<CopyStatus>('idle');

  const code = node?.children[0];
  const classes = code?.type === 'element' ? code.properties.className : undefined;
  const language = Array.isArray(classes)
    ? classes.map(String).find((c) => c.startsWith('language-'))?.slice('language-'.length)
    : undefined;

  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(preRef.current?.textContent?.replace(/\n$/, '') ?? '');
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{language ?? 'text'}</span>
        <button type="button" onClick={copy} aria-live="polite">
          {copyLabels[status]}
        </button>
      </div>
      <pre ref={preRef} {...props}>
        {children}
      </pre>
    </div>
  );
}

const components: Components = {
  pre: CodeBlock,
  a({ node, href, children, ...props }) {
    const external = /^(https?:)?\/\//i.test(href ?? '');
    return (
      <a {...props} href={href} {...(external && { target: '_blank', rel: 'noopener noreferrer' })}>
        {children}
      </a>
    );
  },
  table({ node, ...props }) {
    return (
      <div className="md-table">
        <table {...props} />
      </div>
    );
  },
  img({ node, alt, ...props }) {
    return <img {...props} alt={alt ?? ''} loading="lazy" decoding="async" />;
  },
};

interface MarkdownNotesProps {
  markdown: string;
  className?: string;
}

export const MarkdownNotes = memo(function MarkdownNotes({ markdown, className }: MarkdownNotesProps) {
  return (
    <div className={['prose-algo', className].filter(Boolean).join(' ')}>
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
});
