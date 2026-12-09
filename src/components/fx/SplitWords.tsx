import type { CSSProperties } from 'react'

// Заголовок, который появляется по словам. Текст не меняется -
// каждое слово только оборачивается в два <span> для анимации.
export function SplitWords({ text, delay = 120 }: { text: string; delay?: number }) {
  let index = 0
  return (
    <span style={{ '--base': `${delay}ms` } as CSSProperties}>
      {text.split(/(\s+)/).map((part, i) =>
        /^\s+$/.test(part) || part === '' ? (
          part && ' '
        ) : (
          <span key={i} className="word">
            <span style={{ '--i': index++ } as CSSProperties}>{part}</span>
          </span>
        ),
      )}
    </span>
  )
}
