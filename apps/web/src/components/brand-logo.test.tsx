import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandLogo } from "./brand-logo";

describe("BrandLogo", () => {
  it("renders auto horizontal lockup with both dark and light SVG assets", () => {
    render(<BrandLogo variant="horizontal" />);
    const imgs = screen.getAllByRole("img", { name: "FLUX" });
    expect(imgs).toHaveLength(2);
    expect(imgs[0]).toHaveAttribute("src", "/brand/flux-horizontal-white.svg");
    expect(imgs[1]).toHaveAttribute("src", "/brand/flux-horizontal-black.svg");
  });

  it("renders orange symbol variant with decorative empty alt when requested", () => {
    const { container } = render(
      <BrandLogo variant="symbol" tone="orange" decorative />
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "/brand/flux-symbol-orange.svg");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("aria-hidden", "true");
  });
});
