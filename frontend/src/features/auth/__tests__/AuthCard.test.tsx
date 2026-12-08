import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthCard } from "@/features/auth/components/AuthCard";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

describe("AuthCard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
    vi.restoreAllMocks();
  });

  it("shows validation error when submitting empty fields", async () => {
    const user = userEvent.setup();
    render(<AuthCard />);

    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByText(/login id must be at least 3 characters/i)).toBeInTheDocument();
  });

  it("submits valid credentials and redirects to workspace", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ user: { loginId: "rythmjagga@gmail.com" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(<AuthCard />);

    await user.type(screen.getByLabelText(/login id/i), "rythmjagga@gmail.com");
    await user.type(screen.getByLabelText(/^password$/i), "kira@511");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/auth/login",
        expect.objectContaining({ method: "POST" })
      );
      expect(pushMock).toHaveBeenCalledWith("/workspace");
    });
  });

  it("displays server error on invalid credentials", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Invalid Login ID or password." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(<AuthCard />);

    const loginInput = screen.getByLabelText(/login id/i);
    const passInput = screen.getByLabelText(/^password$/i);
    await user.clear(loginInput);
    await user.type(loginInput, "rythmjagga@gmail.com");
    await user.clear(passInput);
    await user.type(passInput, "wrongpass");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /invalid login id or password/i
    );
  });
});
