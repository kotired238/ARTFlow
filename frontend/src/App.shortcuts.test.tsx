import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import { renderWithProviders } from "./test/render";
import { mockWorkspaceApi } from "./test/workspaceApi";

async function openBoard() {
  const api = mockWorkspaceApi();
  renderWithProviders(<App />);
  const user = userEvent.setup();
  await screen.findByText("Sprint work"); // board: team 1, active sprint 2
  return { ...api, user };
}

const palette = () => screen.queryByRole("dialog", { name: "Command palette" });

describe("Command palette", () => {
  it("opens with Ctrl+K and Meta+K and closes with Escape", async () => {
    const { user } = await openBoard();
    await user.keyboard("{Control>}k{/Control}");
    expect(palette()).toBeInTheDocument();
    expect(screen.getByLabelText("Search commands")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(palette()).not.toBeInTheDocument();
    await user.keyboard("{Meta>}k{/Meta}");
    expect(palette()).toBeInTheDocument();
    await user.click(screen.getByTestId("palette-backdrop"));
    expect(palette()).not.toBeInTheDocument();
  });

  it("navigates to the Backlog view", async () => {
    const { user } = await openBoard();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByLabelText("Search commands"), "backlog");
    expect(within(palette()!).getAllByRole("option")[0]).toHaveTextContent("Go to Backlog");
    await user.keyboard("{Enter}");
    expect(palette()).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Filter by sprint")).toBeInTheDocument();
    expect(window.location.search).toContain("view=backlog");
    expect(screen.getByRole("button", { name: "Backlog" })).toHaveAttribute("aria-current", "page");
  });

  it("opens the create drawer", async () => {
    const { user } = await openBoard();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByLabelText("Search commands"), "create");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "New work item" })).toBeInTheDocument();
  });

  it("moves the selected item to a sprint and persists it", async () => {
    const { user, writes } = await openBoard();
    await user.keyboard("j"); // select the only board item
    expect(screen.getByTestId("card-4")).toHaveAttribute("data-selected", "true");
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByLabelText("Search commands"), "move 26.25");
    const options = within(palette()!).getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Move “Sprint work” to Sprint 26.25");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/api/work-items/4", body: { sprint_id: 3 } });
    expect(await screen.findByText("Moved “Sprint work” to Sprint 26.25")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("card-4")).not.toBeInTheDocument()); // left the board
  });

  it("offers no move commands when nothing is selected", async () => {
    const { user } = await openBoard();
    await user.keyboard("{Control>}k{/Control}");
    const labels = within(palette()!).getAllByRole("option").map((o) => o.textContent);
    expect(labels.some((l) => l?.startsWith("Move"))).toBe(false);
    await user.type(screen.getByLabelText("Search commands"), "move");
    expect(within(palette()!).getByText("No matching commands")).toBeInTheDocument();
  });

  it("navigates results with arrow keys", async () => {
    const { user } = await openBoard();
    await user.keyboard("{Control>}k{/Control}");
    const options = () => within(palette()!).getAllByRole("option");
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}");
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(options()[options().length - 1]).toHaveAttribute("aria-selected", "true"); // wraps
  });
});

describe("Keyboard shortcuts", () => {
  it("J/K move the selection through the backlog list and E opens it", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    const { user } = await (async () => {
      mockWorkspaceApi();
      renderWithProviders(<App />);
      await screen.findByText("Invoice PDF export");
      return { user: userEvent.setup() };
    })();
    await user.keyboard("j");
    expect(screen.getByTestId("row-1")).toHaveAttribute("data-selected", "true");
    await user.keyboard("jj");
    expect(screen.getByTestId("row-3")).toHaveAttribute("data-selected", "true");
    await user.keyboard("j"); // clamped at the end
    expect(screen.getByTestId("row-3")).toHaveAttribute("data-selected", "true");
    await user.keyboard("k");
    expect(screen.getByTestId("row-2")).toHaveAttribute("data-selected", "true");
    await user.keyboard("e");
    expect(await screen.findByRole("dialog", { name: "Work item #2" })).toBeInTheDocument();
    expect(window.location.search).toContain("item=2");
  });

  it("C opens the create drawer", async () => {
    const { user } = await openBoard();
    await user.keyboard("c");
    expect(screen.getByRole("dialog", { name: "New work item" })).toBeInTheDocument();
  });

  it("E does nothing without a selection", async () => {
    const { user } = await openBoard();
    await user.keyboard("e");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores shortcuts while typing, but Ctrl+K still works", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    mockWorkspaceApi();
    renderWithProviders(<App />);
    const user = userEvent.setup();
    await screen.findByText("Invoice PDF export");
    await user.type(screen.getByLabelText("Search work items"), "jkec");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId(/^row-/).some((r) => r.hasAttribute("data-selected"))).toBe(false);
    await user.keyboard("{Control>}k{/Control}");
    expect(palette()).toBeInTheDocument();
  });

  it("does not fire shortcuts while the drawer is open", async () => {
    const { user } = await openBoard();
    await user.keyboard("c");
    const drawer = screen.getByRole("dialog", { name: "New work item" });
    await user.click(within(drawer).getByRole("button", { name: "Close" }));
    await user.keyboard("j");
    await user.keyboard("e");
    expect(await screen.findByRole("dialog", { name: "Work item #4" })).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    expect(palette()).not.toBeInTheDocument();
  });
});
