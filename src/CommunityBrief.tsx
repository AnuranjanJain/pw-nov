import { useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { type Air, type Reading, communityBrief } from './air.ts';

export function CommunityBrief({ locationName, air, selected }: { locationName: string; air: Air; selected?: Reading }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [copied, setCopied] = useState(false);
  const brief = communityBrief(locationName, air, selected);

  async function copy() {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
    } catch {
      if (details.current) details.current.open = true;
    }
  }

  return (
    <section className="community">
      <div>
        <h2>Share with your community</h2>
        <p>Send this area’s public air outlook and a checklist to neighbours or a school group.</p>
      </div>
      <button className="secondary" onClick={() => void copy()}>
        {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Checklist copied' : 'Copy checklist'}
      </button>
      <details ref={details} id="community-copy"><summary>View checklist</summary><pre>{brief}</pre></details>
    </section>
  );
}
