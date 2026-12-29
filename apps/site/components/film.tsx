'use client';

import { useRef, useState } from 'react';
import type { HomeText } from '@/lib/home/en';

const FILM = 'https://media.objectos.ai/hoterp-intro/en/f37c5e468a-1080p.mp4';

/** The introduction film. The file is at Cloudflare R2 and nothing of it is loaded before somebody starts it: README.md, "The film". */
export function Film({ text }: { text: HomeText['film'] }) {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <figure>
      <div className="relative">
        <video
          ref={video}
          className="block aspect-video h-auto w-full rounded-[10px] bg-black"
          // On a phone the browser's own play button would show behind ours.
          controls={started}
          tabIndex={started ? 0 : -1}
          playsInline
          preload="none"
          width={1920}
          height={1080}
          poster={text.poster}
          src={FILM}
          aria-label={text.name}
          onPlay={() => setStarted(true)}
          onPlaying={() => setFailed(false)}
          onError={() => {
            setFailed(true);
            setStarted(false);
          }}
        >
          {text.captions.map(({ lang, name, shown }) => (
            <track key={lang} kind="captions" src={`/film/intro.${lang}.vtt`} srcLang={lang} label={name} default={shown} />
          ))}
        </video>
        {!started && (
          // The browser's own controls start a film from a small button in the corner, and the poster looks like a picture.
          <button
            type="button"
            aria-label={text.play}
            onClick={() => {
              setFailed(false);
              // This button goes away. Whoever uses the keyboard goes on in the film.
              video.current?.focus();
              if (video.current?.error) video.current.load();
              video.current?.play().catch(() => {});
            }}
            className="absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#c8371b] text-white shadow-xl hover:bg-[#a92d15] md:size-24"
          >
            <svg viewBox="0 0 24 24" className="ml-[8%] w-1/2" fill="currentColor" aria-hidden="true">
              <path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5Z" />
            </svg>
          </button>
        )}
      </div>
      <p role="status" className={failed ? 'mt-4 text-base text-hot' : 'sr-only'}>
        {failed && text.failed}
      </p>
      <noscript>
        <a href={FILM}>{text.play}</a>
      </noscript>
      <figcaption className="mt-4 text-base text-fd-muted-foreground">{text.caption}</figcaption>
    </figure>
  );
}
