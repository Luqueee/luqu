import { useState } from 'react';
import { Check, CircleAlert, Copy } from 'lucide-react';
import { Button } from './ui/button';

const labels = {
  idle: { Icon: Copy, button: 'Copy' },
  copied: { Icon: Check, button: 'Copied' },
  failed: { Icon: CircleAlert, button: 'Copy failed' },
} as const;

function announcement(status: keyof typeof labels, label: string): string {
  if (status === 'copied') return `${label} copied.`;
  return status === 'failed' ? 'Could not copy. Select the text to copy it manually.' : '';
}

export function CopyButton({
  text,
  label,
  dark = false,
  iconOnly = false,
}: {
  text: string;
  label: string;
  dark?: boolean;
  iconOnly?: boolean;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  const { Icon, button } = labels[status];

  return (
    <>
      <Button
        className={dark ? 'text-white/85' : 'text-site-link'}
        aria-label={`Copy ${label}`}
        title={iconOnly ? `Copy ${label}` : undefined}
        onClick={copy}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {!iconOnly && button}
      </Button>
      <span className="sr-only" role="status">
        {announcement(status, label)}
      </span>
    </>
  );
}
