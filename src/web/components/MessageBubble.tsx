import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';

let hookInstalled = false;
function installLinkHook() {
  if (hookInstalled) return;
  hookInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

export function renderMarkdown(markdown: string): string {
  installLinkHook();
  const html = marked.parse(markdown, { async: false, breaks: true, gfm: true }) as string;
  return DOMPurify.sanitize(html);
}

export function MessageBubble(p: { markdown: string; from: 'user' | 'agent' }) {
  const html = useMemo(() => (p.from === 'agent' ? renderMarkdown(p.markdown) : ''), [p.markdown, p.from]);
  if (p.from === 'user') return <div className="bubble bubble-user">{p.markdown}</div>;
  return <div className="bubble bubble-agent" dangerouslySetInnerHTML={{ __html: html }} />;
}
