import { CopyButton } from '@/components/Quick';

/**
 * A code block in the home page's frame: a title, the file or terminal it belongs to, and a copy
 * button. No syntax colours; comments are set back. A terminal has no line numbers.
 */
export function CodeFrame({
  title,
  code,
  term = false,
}: {
  title: string;
  code: string;
  term?: boolean;
}) {
  return (
    <div className={term ? 'code code--term' : 'code'} data-ground="night">
      <div className="code__bar">
        <span className="code__title">{title}</span>
        <CopyButton text={code} />
      </div>
      <pre tabIndex={0}>
        <code>
          {code.split('\n').map((line, i) => (
            <span
              key={i}
              className="code__line"
              data-note={line.trimStart().startsWith('#') ? '' : undefined}
            >
              {term ? words(line) : line || ' '}
              {'\n'}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

/** A terminal line wraps between words only, so a flag such as --real-funds stays whole. */
function words(line: string) {
  if (!line) return ' ';
  return line.split(/( +)/).map((part, i) =>
    part.trim() ? (
      <span key={i} className="code__word">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** The install command, with a copy button, as the home page shows npm's. */
export function InstallCommand({ command }: { command: string }) {
  return (
    <div className="quick__cmd">
      <code>
        <span aria-hidden="true" className="mute">
          ${' '}
        </span>
        {command}
      </code>
      <CopyButton text={command} />
    </div>
  );
}
