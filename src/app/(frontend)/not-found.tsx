import Link from 'next/link'

import { delay } from '@/lib/cx'

export default function NotFound() {
  return (
    <div className="relative mx-auto flex min-h-[72svh] max-w-[1600px] flex-col items-center justify-center overflow-hidden px-5 py-24 text-center">
      <p
        aria-hidden="true"
        className="display pointer-events-none select-none text-[44vw] leading-[0.8] text-transparent [-webkit-text-stroke:1px_rgb(122_112_103/0.35)] lg:text-[26rem]"
        data-depth="-24"
      >
        404
      </p>
      <div className="relative -mt-[12vw] lg:-mt-40">
        <p className="eyebrow rise text-accent">Ошибка 404</p>
        <h1 className="display rise mt-5 text-[2.8rem] lg:text-[5rem]" style={delay(120)}>
          Страница не найдена
        </h1>
        <p
          className="rise mx-auto mt-5 max-w-md font-serif text-xl italic text-muted"
          style={delay(240)}
        >
          Возможно, её перенесли или адрес набран с ошибкой.
        </p>
        <p className="rise mt-10 flex justify-center gap-8" style={delay(360)}>
          <Link href="/" className="eyebrow link-line py-1" data-magnetic="">
            На главную
          </Link>
          <Link href="/search" className="eyebrow link-line py-1" data-magnetic="">
            Поиск
          </Link>
        </p>
      </div>
    </div>
  )
}
