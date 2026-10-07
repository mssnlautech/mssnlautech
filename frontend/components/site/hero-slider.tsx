"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HeroBackdrop } from "@/components/site/hero-backdrop";
import { buttonVariants } from "@/components/ui/button";
import type { HeroSlide } from "@/lib/content/home";
import { cn } from "@/lib/utils";

const INTERVAL_MS = 7000;

export function HeroSlider({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);

  useEffect(() => {
    if (paused || count < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % count), INTERVAL_MS);
    return () => clearInterval(id);
  }, [paused, count]);

  const slide = slides[index];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Highlights"
      className="relative isolate overflow-hidden bg-brand-deep text-white"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {slide.image && (
        <Image
          src={slide.image.src}
          alt={slide.image.alt}
          fill
          preload={index === 0}
          sizes="100vw"
          className="-z-10 object-cover opacity-35"
        />
      )}
      {slide.image ? (
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-br from-brand-deep via-brand-deep/95 to-brand-green/60" />
      ) : (
        <HeroBackdrop />
      )}

      <div className="mx-auto flex min-h-128 max-w-6xl flex-col justify-center px-4 py-16 sm:min-h-144">
        {/* Every slide's verse sits in the same grid cell, so the block is always as tall as
            the longest verse and the content below never jumps when the verse changes. */}
        <div className="grid max-w-3xl">
          {slides.map((s, i) => (
            <figure
              key={s.verse.reference}
              aria-hidden={i !== index}
              className={cn(
                "col-start-1 row-start-1 transition-opacity duration-500 motion-reduce:transition-none",
                i === index ? "opacity-100" : "invisible opacity-0",
              )}
            >
              <blockquote lang="ar" dir="rtl" className="w-fit font-arabic text-3xl leading-loose text-brand-neon sm:text-4xl">
                {s.verse.arabic}
              </blockquote>
              <figcaption className="mt-1 text-sm text-white/75">
                {s.verse.translation} <span className="text-white/50">— {s.verse.reference}</span>
              </figcaption>
            </figure>
          ))}
        </div>

        <div
          key={index}
          aria-roledescription="slide"
          aria-label={`${index + 1} of ${count}`}
          className="mt-10 max-w-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500"
        >
          <p className="text-sm font-medium uppercase tracking-widest text-brand-lime">{slide.eyebrow}</p>
          <h1 className="mt-3 font-heading text-4xl font-semibold leading-[1.1] sm:text-6xl">{slide.title}</h1>
          <p className="mt-5 max-w-xl text-lg text-white/80">{slide.text}</p>
          <Link
            href={slide.cta.href}
            className={cn(buttonVariants({ size: "lg" }), "mt-8 h-11 bg-brand-lime px-6 text-base text-brand-deep hover:bg-brand-neon")}
          >
            {slide.cta.label}
          </Link>
        </div>

        {count > 1 && (
          <div className="mt-12 flex items-center gap-4">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous slide"
              className="grid size-10 place-items-center rounded-full border border-white/30 transition hover:bg-white/10"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} size={20} />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next slide"
              className="grid size-10 place-items-center rounded-full border border-white/30 transition hover:bg-white/10"
            >
              <HugeiconsIcon icon={ArrowRight01Icon} size={20} />
            </button>
            <div className="ml-2 flex gap-2">
              {slides.map((s, i) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show slide ${i + 1}`}
                  aria-current={i === index}
                  className={cn("h-1.5 rounded-full transition-all", i === index ? "w-8 bg-brand-lime" : "w-3 bg-white/40 hover:bg-white/70")}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
