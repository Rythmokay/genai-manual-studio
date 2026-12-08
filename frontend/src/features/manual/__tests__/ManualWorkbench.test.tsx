import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManualWorkbench } from "@/features/manual/components/ManualWorkbench";

const mockSession = {
  sub: "usr-demo-01",
  loginId: "rythmjagga@gmail.com",
  displayName: "Rythm Jagga",
  role: "admin" as const,
  iat: 1_700_000_000,
  exp: 1_700_028_800,
};

describe("ManualWorkbench", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders streamlined workbench, version control, exports, and sidebar chatbot", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/fonts")) {
        return new Response(JSON.stringify({ total: 0, fonts: [] }), { status: 200 });
      }
      if (url.includes("/api/manual/history")) {
        return new Response(JSON.stringify({ revisions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ samples: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    render(<ManualWorkbench session={mockSession} />);

    expect(screen.getByRole("button", { name: /^pdf$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^curve pdf$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^corel \.svg$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^template$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^google font family$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /v1 \(1\)/i })).toBeInTheDocument();
    expect(
      screen.getByRole("complementary", { name: /manual assistant chatbot sidebar/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/lorem ipsum/i).length).toBeGreaterThan(0);
  });

  it("auto-applies AI changes, records version history, and allows moving back to v1", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/manual/samples")) {
        return new Response(JSON.stringify({ samples: [] }), { status: 200 });
      }
      if (url.includes("/api/fonts")) {
        return new Response(JSON.stringify({ total: 0, fonts: [] }), { status: 200 });
      }
      if (url.includes("/api/manual/history")) {
        return new Response(JSON.stringify({ revisions: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          reply: "Updated product name.",
          meta: "rust:llm",
          autoApply: true,
          suggestedPatch: {
            productName: "AUDIOCULAR ZEN PRO",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    render(<ManualWorkbench session={mockSession} />);

    await user.type(
      screen.getByPlaceholderText(/message or paste content/i),
      "change product name to AUDIOCULAR ZEN PRO"
    );
    await user.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => {
      expect(screen.getAllByText("AUDIOCULAR ZEN PRO").length).toBeGreaterThan(0);
      expect(screen.getByText(/recorded v2/i)).toBeInTheDocument();
    });

    // Open Version History and restore back to v1
    await user.click(screen.getByRole("button", { name: /v2 \(2\)/i }));
    expect(screen.getByText(/version history \(2 recorded\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /restore/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /v3 \(3\)/i })).toBeInTheDocument();
    });
  });
});
