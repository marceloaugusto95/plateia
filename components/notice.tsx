import type { ReactNode } from "react";

type Props = { title: string; text: string; children?: ReactNode };

/** For when there is only one thing to say on the page. */
export function Notice({ title, text, children }: Props) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-4 py-16 sm:py-24">
      <h1 className="font-poster text-5xl leading-[0.95] font-extrabold">
        {title}
      </h1>
      <p className="text-lg text-haze">{text}</p>
      {children}
    </div>
  );
}
