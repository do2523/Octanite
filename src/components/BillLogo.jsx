// Logos are served from public/logos, so showing one never tells another site what you subscribe to.
const LOGOS = [
  [/crunch/i, 'crunch.png'],
  [/open\s?ai|chatgpt/i, 'openai.svg'],
  [/anthropic|claude/i, 'anthropic.svg'],
  [/digital\s?ocean/i, 'digitalocean.svg'],
  [/amazon prime|prime video/i, 'amazonprime.svg'],
  [/spotify/i, 'spotify.svg'],
  [/hulu/i, 'hulu.svg'],
];

/** The company's logo when Ocanite has it, otherwise the bill's first letter. Decorative: the name sits beside it. */
export default function BillLogo({ name }) {
  const file = LOGOS.find(([pattern]) => pattern.test(name))?.[1];
  if (file) return <img className="bill-logo" src={`/logos/${file}`} alt="" width="40" height="40" />;
  return <span className="bill-logo letter" aria-hidden="true">{[...name][0].toUpperCase()}</span>;
}
