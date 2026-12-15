import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App } from "../App";
import { renderWithProviders } from "../test/render";
import { mockWorkspaceApi, workItemCalls } from "../test/workspaceApi";

function openBacklog(url = "/?view=backlog") {
  window.history.replaceState(null, "", url);
  const api = mockWorkspaceApi();
  renderWithProviders(<App />);
  return { ...api, user: userEvent.setup() };
}

const rowTitles = () =>
  screen.queryAllByTestId(/^row-/).map((r) => within(r).getAllByRole("cell")[2]!.querySelector("p")!.textContent);

describe("Backlog filtering", () => {
  it("defaults to unscheduled items in the organization", async () => {
    const { calls } = openBacklog();
    await screen.findByText("Invoice PDF export");
    expect(workItemCalls(calls)).toContain("organization_id=1&unscheduled=true");
    expect(rowTitles()).toEqual(["Invoice PDF export", "Login rate limiting", "Fix invoice rounding"]);
    expect(screen.getByTestId("backlog-totals")).toHaveTextContent("3 items · 10 pts");
  });

  it("filters by team, sprint and status and reflects them in the URL", async () => {
    const { calls, user } = openBacklog();
    await screen.findByText("Invoice PDF export");

    await user.selectOptions(screen.getByLabelText("Filter by team"), "1");
    await waitFor(() => expect(rowTitles()).toEqual(["Invoice PDF export", "Fix invoice rounding"]));
    expect(workItemCalls(calls)).toContain("organization_id=1&team_id=1&unscheduled=true");

    await user.selectOptions(screen.getByLabelText("Filter by status"), "Backlog");
    await waitFor(() => expect(rowTitles()).toEqual(["Fix invoice rounding"]));

    await user.selectOptions(screen.getByLabelText("Filter by status"), "");
    await user.selectOptions(screen.getByLabelText("Filter by sprint"), "all");
    await waitFor(() => expect(rowTitles()).toEqual(["Invoice PDF export", "Fix invoice rounding", "Sprint work"]));
    expect(workItemCalls(calls)).toContain("organization_id=1&team_id=1");

    await user.selectOptions(screen.getByLabelText("Filter by sprint"), "2");
    await waitFor(() => expect(rowTitles()).toEqual(["Sprint work"]));
    expect(workItemCalls(calls)).toContain("organization_id=1&team_id=1&sprint_id=2");
    expect(window.location.search).toContain("view=backlog");
    expect(window.location.search).toContain("bteam=1&bsprint=2");
  });

  it("debounces search into a single request", async () => {
    const { calls, user } = openBacklog();
    await screen.findByText("Invoice PDF export");
    await user.type(screen.getByLabelText("Search work items"), "invoice");
    await waitFor(() => expect(rowTitles()).toEqual(["Invoice PDF export", "Fix invoice rounding"]));
    const searches = workItemCalls(calls).filter((q) => q.includes("q="));
    expect(searches).toEqual(["organization_id=1&unscheduled=true&q=invoice"]);
    expect(window.location.search).toContain("q=invoice");
  });

  it("shows an empty state that can clear the filters", async () => {
    const { user } = openBacklog("/?view=backlog&q=zzz");
    expect(await screen.findByText("No items match these filters.")).toBeInTheDocument();
    expect(screen.getByLabelText("Search work items")).toHaveValue("zzz");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await screen.findByText("Invoice PDF export");
    expect(screen.getByLabelText("Search work items")).toHaveValue("");
  });

  it("restores filters from the URL on load", async () => {
    const { calls } = openBacklog("/?view=backlog&bteam=2&bsprint=all&bstatus=Done");
    await screen.findByText("Done earlier");
    expect(workItemCalls(calls)).toContain("organization_id=1&team_id=2&status=Done");
    expect(screen.getByLabelText("Filter by status")).toHaveValue("Done");
  });
});

describe("Bulk assign", () => {
  it("assigns the checked items to a sprint in one request", async () => {
    const { user, writes, store } = openBacklog();
    await screen.findByText("Invoice PDF export");
    const bar = screen.getByRole("region", { name: "Bulk actions" });
    expect(within(bar).getByRole("button", { name: "Assign" })).toBeDisabled();

    await user.click(screen.getByLabelText("Select Invoice PDF export"));
    await user.click(screen.getByLabelText("Select Fix invoice rounding"));
    expect(bar).toHaveTextContent("2 selected · 7 pts");
    expect(within(bar).getByLabelText("Target sprint")).toHaveValue("3"); // next planned sprint

    await user.click(within(bar).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: "/api/work-items/bulk-sprint", body: { ids: [1, 3], sprint_id: 3 } });
    expect(await screen.findByText("Moved 2 items to Sprint 26.25")).toBeInTheDocument();
    // List refetched: assigned items left the "No sprint" view; selection cleared.
    await waitFor(() => expect(rowTitles()).toEqual(["Login rate limiting"]));
    expect(bar).toHaveTextContent("Select items to assign");
    expect(store.items.find((i) => i.id === 1)!.sprint_id).toBe(3);
  });

  it("selects all visible rows, then clears", async () => {
    const { user } = openBacklog();
    await screen.findByText("Invoice PDF export");
    const all = screen.getByLabelText("Select all visible items");
    await user.click(all);
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("3 selected · 10 pts");
    await user.click(screen.getByLabelText("Select Login rate limiting"));
    expect((all as HTMLInputElement).indeterminate).toBe(true);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("Select items to assign");
  });

  it("selects a range with shift-click", async () => {
    const { user } = openBacklog();
    await screen.findByText("Invoice PDF export");
    await user.click(screen.getByLabelText("Select Invoice PDF export"));
    fireEvent.click(screen.getByLabelText("Select Fix invoice rounding"), { shiftKey: true });
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("3 selected · 10 pts");
    // Shift-clicking a checked row unchecks the range from the anchor (row 3) back to it: rows 2–3.
    fireEvent.click(screen.getByLabelText("Select Login rate limiting"), { shiftKey: true });
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("1 selected · 5 pts");
  });

  it("drops selected rows that the filters hide", async () => {
    const { user } = openBacklog();
    await screen.findByText("Invoice PDF export");
    await user.click(screen.getByLabelText("Select Login rate limiting"));
    await user.selectOptions(screen.getByLabelText("Filter by team"), "1");
    await waitFor(() => expect(rowTitles()).toEqual(["Invoice PDF export", "Fix invoice rounding"]));
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("Select items to assign");
  });

  it("keeps the selection and reports the server error when assignment fails", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    mockWorkspaceApi({
      "POST /api/work-items/bulk-sprint": () => ({
        status: 422,
        body: { detail: [{ loc: ["body", "sprint_id"], msg: "Sprint 3 belongs to a different organization than item(s) 1" }] },
      }),
    });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    await screen.findByText("Invoice PDF export");
    await user.click(screen.getByLabelText("Select Invoice PDF export"));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bulk assign failed: sprint_id: Sprint 3 belongs to a different organization");
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("1 selected");
    expect(rowTitles()).toContain("Invoice PDF export");
  });
});

describe("Hierarchy in the backlog view", () => {
  it("refetches rollups from the server after a bulk assign changes work items", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    let percent = 38.1;
    const epicsBody = () => [
      { id: 1, organization_id: 1, title: "Customer Portal", description: "", feature_count: 0,
        progress: { total_items: 6, done_items: 2, total_points: 21, done_points: 8, percent },
        created_at: "", updated_at: "" },
    ];
    const { calls } = mockWorkspaceApi({ "GET /api/epics": () => ({ body: epicsBody() }) });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    const tree = await screen.findByRole("tree", { name: "Epics and features" });
    await waitFor(() => expect(within(tree).getAllByTestId("rollup-percent")[0]).toHaveTextContent("38.1%"));
    const epicFetches = () => calls.filter((c) => c.path === "/api/epics").length;
    const before = epicFetches();

    percent = 52.4; // server-side rollup changes once items move
    await user.click(screen.getByLabelText("Select Invoice PDF export"));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(within(tree).getAllByTestId("rollup-percent")[0]).toHaveTextContent("52.4%"));
    expect(epicFetches()).toBeGreaterThan(before);
  });
});

describe("Backlog resilience", () => {
  it("drops team/sprint filters from the URL that no longer exist", async () => {
    const { calls } = openBacklog("/?view=backlog&bteam=99&bsprint=99");
    await screen.findByText("Invoice PDF export");
    await waitFor(() => expect(window.location.search).not.toMatch(/bteam|bsprint/));
    expect(screen.getByLabelText("Filter by team")).toHaveValue("");
    expect(screen.getByLabelText("Filter by sprint")).toHaveValue("none");
    expect(workItemCalls(calls).at(-1)).toBe("organization_id=1&unscheduled=true");
  });

  it("shows a hierarchy error with retry when epics fail to load", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    let fail = true;
    const { calls } = mockWorkspaceApi({
      "GET /api/epics": () => (fail ? { status: 503, body: { detail: "Service unavailable" } } : { body: [] }),
    });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    const tree = await screen.findByRole("region", { name: "Feature hierarchy" });
    expect(await within(tree).findByRole("alert")).toHaveTextContent("Service unavailable");
    fail = false;
    await user.click(within(tree).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(within(tree).queryByRole("alert")).not.toBeInTheDocument());
    expect(within(tree).getByText("No epics in this organization yet")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/api/epics").length).toBeGreaterThanOrEqual(2);
  });

  it("keeps working and reports errors when the backend is unreachable during a bulk assign", async () => {
    window.history.replaceState(null, "", "/?view=backlog");
    mockWorkspaceApi({ "POST /api/work-items/bulk-sprint": () => Promise.reject(new TypeError("Failed to fetch")) });
    renderWithProviders(<App />);
    const user = userEvent.setup();
    await screen.findByText("Invoice PDF export");
    await user.click(screen.getByLabelText("Select Invoice PDF export"));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bulk assign failed: Cannot reach the ARTFlow API");
    expect(screen.getByRole("region", { name: "Bulk actions" })).toHaveTextContent("1 selected");
  });
});
