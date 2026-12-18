/* eslint-disable @next/next/no-img-element */
import React from "react";
import { cn } from "@/lib/utils";

export type BrandLogoVariant = "horizontal" | "symbol" | "stacked" | "wordmark";
export type BrandLogoTone = "auto" | "light" | "dark" | "orange";

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  tone?: BrandLogoTone;
  size?: "sm" | "md" | "lg";
  decorative?: boolean;
  className?: string;
}

const DIMENSIONS: Record<
  BrandLogoVariant,
  { width: number; height: number; heights: Record<"sm" | "md" | "lg", string> }
> = {
  horizontal: {
    width: 593,
    height: 144,
    heights: { sm: "h-6 w-auto", md: "h-7 w-auto", lg: "h-9 w-auto" },
  },
  symbol: {
    width: 512,
    height: 512,
    heights: { sm: "h-6 w-6", md: "h-8 w-8", lg: "h-10 w-10" },
  },
  stacked: {
    width: 440,
    height: 440,
    heights: { sm: "h-14 w-14", md: "h-20 w-20", lg: "h-28 w-28" },
  },
  wordmark: {
    width: 512,
    height: 72,
    heights: { sm: "h-4 w-auto", md: "h-5 w-auto", lg: "h-6 w-auto" },
  },
};

function getSrc(variant: BrandLogoVariant, mode: "white" | "black" | "orange"): string {
  if (variant === "wordmark" && mode === "orange") {
    return "/brand/flux-wordmark-white.svg";
  }
  return `/brand/flux-${variant}-${mode}.svg`;
}

export function BrandLogo({
  variant = "horizontal",
  tone = "auto",
  size = "md",
  decorative = false,
  className,
}: BrandLogoProps) {
  const dim = DIMENSIONS[variant];
  const sizeClass = dim.heights[size];
  const alt = decorative ? "" : "FLUX";

  if (tone === "orange") {
    return (
      <img
        src={getSrc(variant, "orange")}
        alt={alt}
        width={dim.width}
        height={dim.height}
        aria-hidden={decorative || undefined}
        className={cn("select-none object-contain", sizeClass, className)}
      />
    );
  }

  if (tone === "light") {
    return (
      <img
        src={getSrc(variant, "white")}
        alt={alt}
        width={dim.width}
        height={dim.height}
        aria-hidden={decorative || undefined}
        className={cn("select-none object-contain", sizeClass, className)}
      />
    );
  }

  if (tone === "dark") {
    return (
      <img
        src={getSrc(variant, "black")}
        alt={alt}
        width={dim.width}
        height={dim.height}
        aria-hidden={decorative || undefined}
        className={cn("select-none object-contain", sizeClass, className)}
      />
    );
  }

  // Auto tone: white lockup on dark surfaces, black lockup on light surfaces
  return (
    <span className={cn("inline-flex items-center shrink-0", className)}>
      <img
        src={getSrc(variant, "white")}
        alt={alt}
        width={dim.width}
        height={dim.height}
        aria-hidden={decorative || undefined}
        className={cn("hidden dark:block select-none object-contain", sizeClass)}
      />
      <img
        src={getSrc(variant, "black")}
        alt={alt}
        width={dim.width}
        height={dim.height}
        aria-hidden={decorative || undefined}
        className={cn("block dark:hidden select-none object-contain", sizeClass)}
      />
    </span>
  );
}
