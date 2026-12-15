import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { App, defaultSprintId } from "./App";
import { mockApi, type MockRequest } from "./test/fetchMock";
import { epics, features, item, load, org, sprints, teams } from "./test/fixtures";
import { renderWithProviders } from "./test/render";

function setupApi() {
  return mockApi({
    "GET /api/organizations": [org],
    "GET /api/teams": teams,
    "GET /api/sprints": sprints,
    "GET /api/epics": epics,
    "GET /api/features": features,
    "GET /api/teams/1/sprints/2/load": load(1, 2, 21, 40),
    "GET /api/teams/2/sprints/2/load": load(2, 2, 13, 10),
    "GET /api/teams/1/sprints/3/load": load(1, 3, 8, 40),
    "GET /api/teams/2/sprints/3/load": load(2, 3, 0, 10),
    "GET /api/work-items": (req: MockRequest) => ({
      body: [item({ id: 1, title: `Sprint ${req.query.get("sprint_id")} item`, sprint_id: Number(req.query.get("sprint_id")) })],
    }),
  });
}

describe("App top navigation", () => {
  it("defaults to the first team and the active sprint, reflected in the URL", async () => {
    const { calls } = setupApi();
    renderWithProviders(<App />);
    expect(await screen.findByText("Sprint 2 item")).toBeInTheDocument();
    expect(screen.getByLabelText("Select sprint")).toHaveValue("2");
    expect(screen.getByRole("button", { name: "Select team" })).toHaveTextContent("Phoenix");
    expect(window.location.search).toBe("?team=1&sprint=2");
    const boardCall = calls.find((c) => c.path === "/api/work-items")!;
    expect(boardCall.query.toString()).toBe("team_id=1&sprint_id=2");
  });

  it("shows committed vs capacity per team and flags over-capacity teams", async () => {
    setupApi();
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await screen.findByText("Sprint 2 item");
    await user.click(screen.getByRole("button", { name: "Select team" }));
    const list = screen.getByRole("listbox", { name: "Teams" });
    const phoenix = within(list).getByRole("option", { name: /Phoenix/ });
    const atlas = within(list).getByRole("option", { name: /Atlas/ });
    expect(within(phoenix).getByText("21 / 40 pts")).not.toHaveClass("text-red-600");
    expect(within(atlas).getByText("13 / 10 pts")).toHaveClass("text-red-600");

    await user.click(atlas);
    expect(screen.getByRole("button", { name: "Select team" })).toHaveTextContent("Atlas");
    await waitFor(() => expect(window.location.search).toBe("?team=2&sprint=2"));
  });

  it("switching sprint reloads the board and loads for that sprint", async () => {
    const { calls } = setupApi();
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await screen.findByText("Sprint 2 item");
    await user.selectOptions(screen.getByLabelText("Select sprint"), "3");
    expect(await screen.findByText("Sprint 3 item")).toBeInTheDocument();
    expect(calls.some((c) => c.path === "/api/teams/1/sprints/3/load")).toBe(true);
    expect(screen.getByRole("button", { name: "Select team" })).toHaveTextContent("8 / 40 pts");
  });

  it("restores selection from the URL and ignores stale ids", async () => {
    window.history.replaceState(null, "", "/?team=2&sprint=3");
    setupApi();
    renderWithProviders(<App />);
    expect(await screen.findByText("Sprint 3 item")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select team" })).toHaveTextContent("Atlas");

    window.history.replaceState(null, "", "/?team=99&sprint=99");
  });

  it("opens the create drawer from + New Work Item", async () => {
    setupApi();
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await screen.findByText("Sprint 2 item");
    await user.click(screen.getByRole("button", { name: "+ New Work Item" }));
    const dialog = screen.getByRole("dialog", { name: "New work item" });
    expect(within(dialog).getByLabelText("Team")).toHaveValue("1");
    expect(within(dialog).getByLabelText("Sprint")).toHaveValue("2");
    expect(within(dialog).getByLabelText("Title")).toHaveFocus();
  });

  it("shows a retryable error when the API is unreachable", async () => {
    mockApi({ "GET /api/organizations": () => Promise.reject(new TypeError("Failed to fetch")) });
    renderWithProviders(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Cannot reach the ARTFlow API/);
  });
});

describe("defaultSprintId", () => {
  it("prefers active, then planned, then the latest sprint", () => {
    expect(defaultSprintId(sprints)).toBe(2);
    expect(defaultSprintId(sprints.filter((s) => s.status !== "Active"))).toBe(3);
    expect(defaultSprintId(sprints.filter((s) => s.status === "Completed"))).toBe(1);
    expect(defaultSprintId([])).toBeNull();
  });
});
