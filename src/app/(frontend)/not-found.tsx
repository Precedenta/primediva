import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-24 text-center">
      <p className="text-sm uppercase tracking-widest text-neutral-500">Ошибка 404</p>
      <h1 className="mt-4 font-serif text-5xl">Страница не найдена</h1>
      <p className="mt-6 text-lg text-neutral-600">Возможно, её перенесли или адрес набран с ошибкой.</p>
      <p className="mt-10 flex justify-center gap-6 text-sm uppercase tracking-widest">
        <Link href="/" className="underline underline-offset-4">
          На главную
        </Link>
        <Link href="/search" className="underline underline-offset-4">
          Поиск
        </Link>
      </p>
    </div>
  )
}
