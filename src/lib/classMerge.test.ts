import { expect, it } from "vitest";
import { classMerge } from "./classMerge";

it("lets a later class replace an earlier one it conflicts with", () => {
  expect(classMerge("max-w-4xl p-5", "max-w-md")).toBe("p-5 max-w-md");
  expect(classMerge("px-3 py-1", "p-0")).toBe("p-0");
});

it("keeps classes that only look alike", () => {
  expect(classMerge("pl-1", "pr-3")).toBe("pl-1 pr-3");
  expect(classMerge("text-sm", "text-zinc-500")).toBe("text-sm text-zinc-500");
});

it("replaces a class only under the same variant", () => {
  expect(classMerge("text-zinc-600 dark:text-zinc-400", "text-red-600")).toBe("dark:text-zinc-400 text-red-600");
  expect(classMerge("dark:hover:bg-zinc-900", "dark:hover:bg-zinc-800")).toBe("dark:hover:bg-zinc-800");
});

it("knows the colours defined in globals.css", () => {
  expect(classMerge("bg-white", "bg-floating")).toBe("bg-floating");
  expect(classMerge("border border-zinc-200", "border-floating-border")).toBe("border border-floating-border");
  expect(classMerge("text-xs text-muted", "text-zinc-900")).toBe("text-xs text-zinc-900");
});

it("skips conditions that don't hold and classes that weren't passed", () => {
  const isOpen: boolean = false;
  expect(classMerge("inline-block", isOpen && "rotate-90", undefined, null)).toBe("inline-block");
  expect(classMerge("inline-block", { "rotate-90": isOpen, underline: !isOpen })).toBe("inline-block underline");
});
