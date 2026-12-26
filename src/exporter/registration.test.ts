import vm from "node:vm";
import { describe, it, expect, beforeEach } from "vitest";
import { generateSnippet } from "./snippet.js";
import { generateHtmlEmbed } from "./html-embed.js";
import { generateUserscript } from "./userscript.js";
import { generateReactHook } from "./react-hook.js";
import { makeToolSpec, resetIdCounter } from "../__fixtures__/index.js";

beforeEach(() => {
  resetIdCounter();
});

const tools = () => [
  makeToolSpec({ name: "shop_search" }),
  makeToolSpec({ name: "shop_cart" }),
];

// The plain-JS exporters, as a browser would run them.
const scripts: Record<string, () => string> = {
  snippet: () =>
    generateSnippet(tools(), { lang: "js", domain: "shop.example" }).files[0].content,
  "html-embed": () =>
    generateHtmlEmbed(tools(), { domain: "shop.example" })
      .files[0].content.replace(/<\/?script>/g, ""),
  userscript: () =>
    generateUserscript(tools(), { domain: "shop.example" }).files[0].content,
};

// A modelContext that, like the browser's, refuses a tool without execute.
function modelContext(registered: string[]) {
  return {
    registerTool(tool: { name: string; execute?: unknown }) {
      if (typeof tool.execute !== "function") {
        throw new TypeError(`${tool.name}: execute is required`);
      }
      registered.push(tool.name);
    },
  };
}

function run(code: string, where: "document" | "navigator"): string[] {
  const registered: string[] = [];
  const document: Record<string, unknown> = { readyState: "complete" };
  const navigator: Record<string, unknown> = {};
  (where === "document" ? document : navigator).modelContext = modelContext(registered);
  vm.runInNewContext(code, {
    document,
    navigator,
    console: { log() {}, warn() {} },
    fetch: async () => ({}),
  });
  return registered;
}

describe("generated registration code", () => {
  for (const [kind, generate] of Object.entries(scripts)) {
    it(`${kind} registers every tool on document.modelContext, the surface Chrome ships`, () => {
      expect(run(generate(), "document")).toEqual(["shop_search", "shop_cart"]);
    });

    it(`${kind} still registers on navigator.modelContext, for polyfills`, () => {
      expect(run(generate(), "navigator")).toEqual(["shop_search", "shop_cart"]);
    });
  }

  it("react hook registers with a signal and aborts it on unmount", () => {
    const content = generateReactHook(tools(), { domain: "shop.example" }).files[0].content;
    expect(content).toContain("document.modelContext ?? navigator.modelContext");
    expect(content).toContain("{ signal: controller.signal }");
    expect(content).toContain("controller.abort();");
  });
});
