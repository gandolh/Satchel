// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginView } from "./LoginPage";

afterEach(cleanup);

describe("the sign-in form", () => {
  it("marks and focuses an empty name, and sends nothing", async () => {
    const onLogin = vi.fn(() => Promise.resolve(true));
    render(<LoginView wardEnabled={false} onLogin={onLogin} />);
    await userEvent.type(screen.getByLabelText("Password"), "hunter2");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const name = screen.getByLabelText("Username");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(name);
    expect(screen.getByText("Enter your username.").id).toBe(name.getAttribute("aria-describedby"));
    expect(onLogin).not.toHaveBeenCalled();

    await userEvent.type(name, "a");
    expect(screen.queryByText("Enter your username.")).toBeNull();
  });

  it("marks an empty password after the name", async () => {
    render(<LoginView wardEnabled={false} onLogin={() => Promise.resolve(true)} />);
    await userEvent.type(screen.getByLabelText("Username"), "  ada  ");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Enter your password.")).toBeTruthy();
  });

  it("sends the trimmed name, and clears and focuses the password after a refusal", async () => {
    const onLogin = vi.fn(() => Promise.resolve(false));
    render(<LoginView wardEnabled={false} onLogin={onLogin} />);
    await userEvent.type(screen.getByLabelText("Username"), "  ada  ");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onLogin).toHaveBeenCalledWith("ada", "wrong");
    const password = screen.getByLabelText<HTMLInputElement>("Password");
    expect(password.value).toBe("");
    expect(document.activeElement).toBe(password);
  });
});
