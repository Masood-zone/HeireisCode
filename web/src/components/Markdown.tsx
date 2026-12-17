// Model text as Markdown. Safe by construction: react-markdown builds React elements (no innerHTML),
// raw HTML in the text is shown as text, and only http(s)/mailto links are kept.
import { memo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';
import { platform } from '../platform';

const safeUrl = (url: string) => (/^(https?:|mailto:)/i.test(url) ? url : '');

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && 'props' in node) return textOf((node as { props: { children?: ReactNode } }).props.children);
  return '';
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const code = textOf(children).replace(/\n$/, '');
  const lang = /language-(\w+)/.exec(String((children as { props?: { className?: string } })?.props?.className ?? ''))?.[1];
  return (
    <div className="group relative my-3 overflow-hidden rounded-card border border-border bg-code">
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5 text-[12px] text-faint">
        <span className="font-mono">{lang ?? 'text'}</span>
        <button type="button" aria-label="Copy code"
          onClick={async () => { if (await platform.copy(code)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }}
          className="rounded-control p-1 text-muted hover:bg-sidebar hover:text-text">
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-[1.6]">{children}</pre>
    </div>
  );
}

const components: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  code: ({ className, children }) => className
    ? <code className={className}>{children}</code>
    : <code className="rounded-[5px] border border-border bg-code px-1.5 py-px font-mono text-[0.86em]">{children}</code>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-gold-text underline underline-offset-2">{children}</a>,
  p: ({ children }) => <p className="my-2.5">{children}</p>,
  ul: ({ children }) => <ul className="my-2.5 list-disc space-y-1.5 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="my-2.5 list-decimal space-y-1.5 pl-6">{children}</ol>,
  h1: ({ children }) => <h3 className="mt-5 mb-2 font-display text-[20px] font-semibold">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-5 mb-2 font-display text-[18px] font-semibold">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-4 mb-2 font-display text-[16px] font-semibold">{children}</h4>,
  blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-gold pl-4 text-muted">{children}</blockquote>,
  table: ({ children }) => <div className="my-3 overflow-x-auto"><table className="w-full border-collapse text-[14px]">{children}</table></div>,
  th: ({ children }) => <th className="border border-border bg-sidebar px-3 py-1.5 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-3 py-1.5">{children}</td>,
  hr: () => <hr className="my-4 border-border" />,
  img: ({ alt }) => <span className="text-faint">[image{alt ? `: ${alt}` : ''}]</span>, // no remote images
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeHighlight, { detect: false }]]} components={components} urlTransform={safeUrl} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
});
